
const mongoose = require("mongoose");
const assert = require("node:assert/strict");

const LoyaltyTransaction =
    require("../models/loyaltyTransaction");

const Customer = require("../models/customer");

const { randomUUID } = require("crypto");

const ObjectId = mongoose.Types.ObjectId;


// ==========================================
// CREATE TEMPORARY TEST TRANSACTION
// ==========================================

function createTransaction(
    transactionType,
    previousBalance,
    pointsChange,
    newBalance
) {

    return new LoyaltyTransaction({

        transactionId: randomUUID(),

        customer: new ObjectId(),

        transactionType,

        previousBalance,

        pointsChange,

        newBalance,

        sale: new ObjectId(),

        returnRecord: [
            "RETURN_REVERSAL",
            "REDEMPTION_RESTORE"
        ].includes(transactionType)
            ? new ObjectId()
            : null,

        discountAmount: 0,

        description: "Loyalty model validation test",

        performedBy: new ObjectId()

    });

}


// ==========================================
// TEST CASES
// ==========================================

const tests = [

    {
        name: "Earn 100 points",
        type: "EARN",
        before: 0,
        change: 100,
        after: 100,
        valid: true
    },

    {
        name: "Redeem 100 available points",
        type: "REDEEM",
        before: 100,
        change: -100,
        after: 0,
        valid: true
    },

    {
        name: "Return creates negative balance",
        type: "RETURN_REVERSAL",
        before: 0,
        change: -100,
        after: -100,
        valid: true
    },

    {
        name: "Earn points to recover negative balance",
        type: "EARN",
        before: -100,
        change: 150,
        after: 50,
        valid: true
    },

    {
        name: "Restore redeemed points",
        type: "REDEMPTION_RESTORE",
        before: -50,
        change: 100,
        after: 50,
        valid: true
    },

    {
        name: "Reject excessive redemption",
        type: "REDEEM",
        before: 50,
        change: -100,
        after: -50,
        valid: false
    },

    {
        name: "Reject redemption from negative balance",
        type: "REDEEM",
        before: -50,
        change: -100,
        after: -150,
        valid: false
    },

    {
        name: "Reject incorrect balance calculation",
        type: "EARN",
        before: 100,
        change: 50,
        after: 200,
        valid: false
    },

    {
        name: "Reject negative earning transaction",
        type: "EARN",
        before: 100,
        change: -50,
        after: 50,
        valid: false
    },

    {
        name: "Reject zero-point transaction",
        type: "ADJUSTMENT",
        before: 100,
        change: 0,
        after: 100,
        valid: false
    },

    {
        name: "Reject decimal points",
        type: "EARN",
        before: 0,
        change: 10.5,
        after: 10.5,
        valid: false
    }

];


// ==========================================
// EXECUTE TESTS
// ==========================================

async function runTests() {

    console.log("\n================================");
    console.log("LOYALTY MODEL VALIDATION TEST");
    console.log("================================\n");

    let passed = 0;
    let failed = 0;

    for (const test of tests) {

        const transaction = createTransaction(
            test.type,
            test.before,
            test.change,
            test.after
        );

        let validationError = null;

        try {

            await transaction.validate();

        } catch (error) {

            validationError = error;

        }

        try {

            if (
                validationError &&
                !(validationError instanceof
                    mongoose.Error.ValidationError)
            ) {
                throw validationError;
            }

            assert.equal(
                validationError === null,
                test.valid
            );

            console.log(
                "PASS:",
                test.name
            );

            passed++;

        } catch (error) {

            console.log(
                "FAIL:",
                test.name,
                error.message
            );

            failed++;

        }

    }

    // Verify Customer model supports negative balances

    try {

        const customer = new Customer({

            customerId: "CUS-TEST",

            name: "Test Customer",

            phone: "4165550199",

            registeredBy: new ObjectId(),

            loyaltyPoints: -100

        });

        await customer.validate();

        console.log(
            "PASS: Customer accepts negative balance"
        );

        passed++;

    } catch (error) {

        console.log(
            "FAIL: Customer negative balance",
            error.message
        );

        failed++;

    }

    console.log("\n================================");

    console.log("Passed:", passed);

    console.log("Failed:", failed);

    console.log("Total:", passed + failed);

    console.log("================================");

    if (failed === 0) {

        console.log(
            "\nALL LOYALTY MODEL TESTS PASSED"
        );

    } else {

        console.log(
            "\nLOYALTY MODEL TESTS FAILED"
        );

        process.exitCode = 1;

    }

}

runTests().catch(error => {

    console.error(error);

    process.exitCode = 1;

});
