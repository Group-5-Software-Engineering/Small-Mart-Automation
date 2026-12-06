// Product tax configuration

const taxRates = {

    P001: 0,
    P002: 0,
    P003: 0,
    P004: 0,
    P005: 0,
    P006: 0.13,
    P007: 0.13,
    P008: 0,
    P009: 0.13,
    P010: 0,

    // Chocolate Cookies - demonstration tax rate
    P011: 0.13

};

// Return the configured tax rate for a product
function getTaxRate(product) {

    if (!Object.prototype.hasOwnProperty.call(
        taxRates, product.sku
    )) {
        throw new Error(
            `Tax rate not configured for ${product.sku}.`
        );
    }

    return taxRates[product.sku];

}

module.exports = {
    taxRates,
    getTaxRate
};