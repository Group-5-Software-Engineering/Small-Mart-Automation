// Observer Design Pattern
// Notifies registered observers when stock changes.

class StockSubject {

    constructor() {
        this.observers = new Set();
    }

    subscribe(observer) {
        this.observers.add(observer);
    }

    unsubscribe(observer) {
        this.observers.delete(observer);
    }

    async notify(event) {
        for (const observer of this.observers) {
            try {
                await observer.update(event);
            } catch (error) {
                console.error(
                    "Observer error:", error.message
                );
            }
        }
    }
}

// Low stock observer
class LowStockObserver {

    update(event) {
        const product = event.product;

        if (product.quantity <= product.reorderThreshold) {
            console.log(
                `[LOW STOCK] ${product.name}: ` +
                `${product.quantity} units remaining`
            );
        } else {
            console.log(
                `[STOCK OK] ${product.name}: ` +
                `${product.quantity} units available`
            );
        }
    }
}

// Inventory activity observer
class InventoryActivityObserver {

    update(event) {
        console.log(
            `[INVENTORY] ${event.type} | ` +
            `${event.product.name} | ` +
            `Quantity change: ${event.quantityDelta}`
        );
    }
}

// Create the shared subject
const stockSubject = new StockSubject();

// Register observers
stockSubject.subscribe(new LowStockObserver());

stockSubject.subscribe(
    new InventoryActivityObserver()
);

module.exports = stockSubject;