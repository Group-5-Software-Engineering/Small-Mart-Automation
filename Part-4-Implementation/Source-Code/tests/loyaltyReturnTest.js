
const assert = require("node:assert/strict");

const {
    calculateReturnLoyalty
} = require("../services/loyaltyService");

let passed = 0;
let failed = 0;


// ==========================================
// SAMPLE ORIGINAL MEMBER SALE
// ==========================================

const sale = {

    _id: "test-sale",

    customer: "test-customer",

    subtotal: 50,

    loyaltyDiscount: 5,

    loyaltyPointsEarned: 45,

    loyaltyPointsRedeemed: 100,

    loyaltyProcessed: true

};


// ==========================================
// TEST HELPER
// ==========================================

function test(name, callback) {

    try {

        callback();

        passed++;

        console.log(`PASS: ${name}`);

    } catch (error) {

        failed++;

        console.error(`FAIL: ${name}`);

        console.error(error.message);

    }

}

function previousReturn(
    subtotal,
    discount,
    reversed,
    restored
) {

    return {

        sale: sale._id,

        customer: sale.customer,

        status: "completed",

        refundSubtotal: subtotal,

        loyaltyDiscountReturned: discount,

        loyaltyPointsReversed: reversed,

        loyaltyPointsRestored: restored,

        loyaltyProcessed: true

    };

}

console.log(
    "\n=========================================="
);

console.log("LOYALTY RETURN CALCULATION TESTS");

console.log(
    "==========================================\n"
);


// ==========================================
// TEST 1: FULL RETURN
// ==========================================

test("Full member return", () => {

    const result = calculateReturnLoyalty(

        sale, [], 45, 5

    );

    assert.equal(
        result.loyaltyPointsReversed, 45
    );

    assert.equal(
        result.loyaltyPointsRestored, 100
    );

    assert.equal(
        result.loyaltyDiscountReturned, 5
    );

});


// ==========================================
// TEST 2: PARTIAL RETURN
// ==========================================

test("Partial member return", () => {

    const result = calculateReturnLoyalty(

        sale, [], 22.50, 2.50

    );

    assert.equal(
        result.loyaltyPointsReversed, 23
    );

    assert.equal(
        result.loyaltyPointsRestored, 50
    );

});


// ==========================================
// TEST 3: REMAINING RETURN
// ==========================================

test("Second return completes original purchase", () => {

    const previous = [

        previousReturn(
            22.50, 2.50, 23, 50
        )

    ];

    const result = calculateReturnLoyalty(

        sale, previous, 22.50, 2.50

    );

    assert.equal(
        result.loyaltyPointsReversed, 22
    );

    assert.equal(
        result.loyaltyPointsRestored, 50
    );

});


// ==========================================
// TEST 4: GUEST RETURN
// ==========================================

test("Guest return has no loyalty adjustments", () => {

    const result = calculateReturnLoyalty(

        { customer: null },

        [],

        20,

        0

    );

    assert.equal(
        result.loyaltyPointsReversed, 0
    );

    assert.equal(
        result.loyaltyPointsRestored, 0
    );

});


// ==========================================
// TEST 5: NO ORIGINAL REDEMPTION
// ==========================================

test("Member return without redeemed points", () => {

    const originalSale = {

        ...sale,

        subtotal: 20,

        loyaltyDiscount: 0,

        loyaltyPointsEarned: 20,

        loyaltyPointsRedeemed: 0

    };

    const result = calculateReturnLoyalty(

        originalSale, [], 10, 0

    );

    assert.equal(
        result.loyaltyPointsReversed, 10
    );

    assert.equal(
        result.loyaltyPointsRestored, 0
    );

});


// ==========================================
// TEST 6: EXCESSIVE REFUND
// ==========================================

test("Reject excessive refund", () => {

    assert.throws(() => {

        calculateReturnLoyalty(

            sale, [], 46, 5

        );

    }, /exceeds/);

});


// ==========================================
// TEST 7: EXCESSIVE DISCOUNT
// ==========================================

test("Reject excessive returned discount", () => {

    assert.throws(() => {

        calculateReturnLoyalty(

            sale, [], 20, 6

        );

    }, /exceeds/);

});


// ==========================================
// TEST 8: UNCONFIRMED ORIGINAL SALE
// ==========================================

test("Reject unprocessed original loyalty", () => {

    assert.throws(() => {

        calculateReturnLoyalty(

            {
                ...sale,

                loyaltyProcessed: false
            },

            [],

            20,

            2

        );

    }, /not confirmed/);

});


// ==========================================
// TEST 9: INVALID HISTORICAL POINTS
// ==========================================

test("Reject inconsistent previous adjustments", () => {

    const previous = [

        previousReturn(
            22.50, 2.50, 10, 50
        )

    ];

    assert.throws(() => {

        calculateReturnLoyalty(

            sale,

            previous,

            10,

            1

        );

    }, /inconsistent/);

});


// ==========================================
// TEST 10: ROUNDING CONSISTENCY
// ==========================================

test("Multiple returns preserve exact total points", () => {

    const first = calculateReturnLoyalty(

        sale, [], 15, 1.67

    );

    const previous = [

        previousReturn(

            15,

            1.67,

            first.loyaltyPointsReversed,

            first.loyaltyPointsRestored

        )

    ];

    const second = calculateReturnLoyalty(

        sale, previous, 15, 1.67

    );

    previous.push(

        previousReturn(

            15,

            1.67,

            second.loyaltyPointsReversed,

            second.loyaltyPointsRestored

        )

    );

    const third = calculateReturnLoyalty(

        sale, previous, 15, 1.66

    );

    assert.equal(

        first.loyaltyPointsReversed +

        second.loyaltyPointsReversed +

        third.loyaltyPointsReversed,

        45

    );

    assert.equal(

        first.loyaltyPointsRestored +

        second.loyaltyPointsRestored +

        third.loyaltyPointsRestored,

        100

    );

});


// ==========================================
// TEST 11: FULLY DISCOUNTED PURCHASE
// ==========================================

test("Fully discounted purchase restores redeemed points", () => {

    const originalSale = {

        ...sale,

        subtotal: 5,

        loyaltyDiscount: 5,

        loyaltyPointsEarned: 0,

        loyaltyPointsRedeemed: 100

    };

    const result = calculateReturnLoyalty(

        originalSale, [], 0, 5

    );

    assert.equal(
        result.loyaltyPointsReversed, 0
    );

    assert.equal(
        result.loyaltyPointsRestored, 100
    );

});


// ==========================================
// TEST 12: NEGATIVE REFUND
// ==========================================

test("Reject negative refund amount", () => {

    assert.throws(() => {

        calculateReturnLoyalty(

            sale, [], -10, 0

        );

    }, /Invalid monetary amount/);

});


// ==========================================
// TEST 13: DUPLICATE FULL RETURN
// ==========================================

test("Reject refund after complete return", () => {

    const previous = [

        previousReturn(
            45, 5, 45, 100
        )

    ];

    assert.throws(() => {

        calculateReturnLoyalty(

            sale, previous, 1, 0

        );

    }, /exceeds/);

});


// ==========================================
// TEST 14: SMALL PURCHASE
// ==========================================

test("Purchase below one dollar earns no points", () => {

    const originalSale = {

        ...sale,

        subtotal: 0.75,

        loyaltyDiscount: 0,

        loyaltyPointsEarned: 0,

        loyaltyPointsRedeemed: 0

    };

    const result = calculateReturnLoyalty(

        originalSale, [], 0.75, 0

    );

    assert.equal(
        result.loyaltyPointsReversed, 0
    );

    assert.equal(
        result.loyaltyPointsRestored, 0
    );

});


// ==========================================
// TEST 15: INVALID GUEST DISCOUNT
// ==========================================

test("Reject guest loyalty discount", () => {

    assert.throws(() => {

        calculateReturnLoyalty(

            { customer: null },

            [],

            10,

            5

        );

    }, /Guest returns/);

});


// ==========================================
// FINAL TEST RESULTS
// ==========================================

console.log(
    "\n=========================================="
);

console.log(`Passed: ${passed}`);

console.log(`Failed: ${failed}`);

console.log(`Total: ${passed + failed}`);

console.log(
    "=========================================="
);

if (failed === 0) {

    console.log(
        "\nALL LOYALTY RETURN CALCULATION TESTS PASSED"
    );

} else {

    process.exitCode = 1;

}
