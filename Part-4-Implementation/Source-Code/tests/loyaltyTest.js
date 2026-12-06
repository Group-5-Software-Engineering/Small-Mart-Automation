
const assert = require("node:assert/strict");

const mongoose = require("mongoose");

const {
    calculateLoyaltySummary,
    getMaximumRedeemablePoints,
    allocateDiscount
} = require("../services/loyaltyService");


// ==========================================
// SAMPLE CUSTOMER
// ==========================================

const customer = {

    _id: new mongoose.Types.ObjectId(),

    customerId: "CUS-TEST-001",

    name: "Test Customer",

    loyaltyPoints: 200,

    status: "active"

};


let passed = 0;

let failed = 0;


function test(name, callback) {

    try {

        callback();

        console.log("PASS:", name);

        passed++;

    } catch (error) {

        console.log("FAIL:", name);

        console.log(error.message);

        failed++;

    }

}


console.log("\n================================");

console.log("LOYALTY SERVICE CALCULATION TEST");

console.log("================================\n");


// TEST 1

test("Guest checkout earns no points", () => {

    const result = calculateLoyaltySummary(
        null,
        50,
        0
    );

    assert.equal(result.loyaltyPointsEarned, 0);

    assert.equal(result.loyaltyDiscount, 0);

});


// TEST 2

test("Customer earns points without redemption", () => {

    const result = calculateLoyaltySummary(
        customer,
        50,
        0
    );

    assert.equal(result.loyaltyPointsEarned, 50);

    assert.equal(result.loyaltyBalanceAfter, 250);

});


// TEST 3

test("Redeem 100 points for $5 discount", () => {

    const result = calculateLoyaltySummary(
        customer,
        50,
        100
    );

    assert.equal(result.loyaltyDiscount, 5);

    assert.equal(result.eligibleSubtotal, 45);

    assert.equal(result.loyaltyPointsEarned, 45);

    assert.equal(result.loyaltyBalanceAfter, 145);

});


// TEST 4

test("Redeem 200 points for $10 discount", () => {

    const result = calculateLoyaltySummary(
        customer,
        50,
        200
    );

    assert.equal(result.loyaltyDiscount, 10);

    assert.equal(result.loyaltyPointsEarned, 40);

    assert.equal(result.loyaltyBalanceAfter, 40);

});


// TEST 5

test("Reject excessive redemption", () => {

    assert.throws(() => {

        calculateLoyaltySummary(
            customer,
            50,
            300
        );

    });

});


// TEST 6

test("Reject invalid redemption block", () => {

    assert.throws(() => {

        calculateLoyaltySummary(
            customer,
            50,
            150
        );

    });

});


// TEST 7

test("Reject guest redemption", () => {

    assert.throws(() => {

        calculateLoyaltySummary(
            null,
            50,
            100
        );

    });

});


// TEST 8

test("Reject inactive customer", () => {

    assert.throws(() => {

        calculateLoyaltySummary({

            ...customer,

            status: "inactive"

        }, 50, 0);

    });

});


// TEST 9

test("Reject discount exceeding subtotal", () => {

    assert.throws(() => {

        calculateLoyaltySummary(
            customer,
            3,
            100
        );

    });

});


// TEST 10

test("Negative balance recovers through earning", () => {

    const result = calculateLoyaltySummary({

        ...customer,

        loyaltyPoints: -100

    }, 150, 0);

    assert.equal(result.loyaltyPointsEarned, 150);

    assert.equal(result.loyaltyBalanceAfter, 50);

});


// TEST 11

test("Reject redemption from negative balance", () => {

    assert.throws(() => {

        calculateLoyaltySummary({

            ...customer,

            loyaltyPoints: -100

        }, 50, 100);

    });

});


// TEST 12

test("Maximum redemption respects subtotal", () => {

    assert.equal(

        getMaximumRedeemablePoints(500, 12),

        200

    );

});


// TEST 13

test("Maximum redemption respects points balance", () => {

    assert.equal(

        getMaximumRedeemablePoints(150, 100),

        100

    );

});


// TEST 14

test("Allocate $5 discount across products", () => {

    const items = [

        { lineTotal: 10 },

        { lineTotal: 20 },

        { lineTotal: 20 }

    ];

    const result = allocateDiscount(items, 5);

    assert.equal(result[0].discountAmount, 1);

    assert.equal(result[1].discountAmount, 2);

    assert.equal(result[2].discountAmount, 2);

});


// TEST 15

test("Discount allocation preserves exact cents", () => {

    const items = [

        { lineTotal: 3.33 },

        { lineTotal: 3.33 },

        { lineTotal: 3.34 }

    ];

    const result = allocateDiscount(items, 5);

    const totalDiscountCents = result.reduce(

        (sum, item) =>

            sum + Math.round(
                item.discountAmount * 100
            ),

        0

    );

    assert.equal(totalDiscountCents, 500);

});


// TEST 16

test("Zero discount preserves original amounts", () => {

    const result = allocateDiscount([

        { lineTotal: 12.99 },

        { lineTotal: 2.49 }

    ], 0);

    assert.equal(result[0].discountAmount, 0);

    assert.equal(result[1].discountAmount, 0);

});


// TEST 17

test("Reject excessive item discount", () => {

    assert.throws(() => {

        allocateDiscount([

            { lineTotal: 2 }

        ], 5);

    });

});


// TEST 18

test("Earn whole points from decimal spending", () => {

    const result = calculateLoyaltySummary(
        customer,
        25.75,
        0
    );

    assert.equal(result.loyaltyPointsEarned, 25);

});


// ==========================================
// FINAL RESULTS
// ==========================================

console.log("\n================================");

console.log("Passed:", passed);

console.log("Failed:", failed);

console.log("Total:", passed + failed);

console.log("================================");

if (failed === 0) {

    console.log(
        "\nALL LOYALTY SERVICE CALCULATION TESTS PASSED"
    );

} else {

    console.log(
        "\nLOYALTY SERVICE TESTS FAILED"
    );

    process.exitCode = 1;

}
