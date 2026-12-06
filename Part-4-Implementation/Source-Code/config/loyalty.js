
// Small Mart customer loyalty configuration

const LOYALTY_RULES = Object.freeze({

    // Earn one point for every eligible dollar spent
    POINTS_PER_DOLLAR: 1,

    // Minimum redemption block
    REDEMPTION_POINTS: 100,

    // Value of each redemption block in dollars
    REDEMPTION_VALUE: 5

});


// Calculate points earned from eligible spending

function calculateEarnedPoints(amount) {

    if (
        typeof amount !== "number" ||
        !Number.isFinite(amount) ||
        amount < 0
    ) {
        throw new Error("Invalid eligible purchase amount.");
    }

    const cents = Math.round(amount * 100);

    if (!Number.isSafeInteger(cents)) {
        throw new Error("Purchase amount is too large.");
    }

    return Math.floor(
        cents * LOYALTY_RULES.POINTS_PER_DOLLAR / 100
    );

}


// Calculate discount from redeemed points

function calculateRedemptionDiscount(points) {

    if (
        !Number.isSafeInteger(points) ||
        points < 0
    ) {
        throw new Error("Invalid redemption points.");
    }

    if (
        points % LOYALTY_RULES.REDEMPTION_POINTS !== 0
    ) {
        throw new Error(
            "Points must be redeemed in blocks of " +
            LOYALTY_RULES.REDEMPTION_POINTS + "."
        );
    }

    const discount =
        (points / LOYALTY_RULES.REDEMPTION_POINTS) *
        LOYALTY_RULES.REDEMPTION_VALUE;

    if (!Number.isSafeInteger(discount * 100)) {
        throw new Error("Discount amount is too large.");
    }

    return discount;

}


module.exports = {

    LOYALTY_RULES,

    calculateEarnedPoints,

    calculateRedemptionDiscount

};
