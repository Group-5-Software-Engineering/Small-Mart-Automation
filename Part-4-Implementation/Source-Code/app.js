require("dotenv").config();

const express = require("express");
const mongoose = require("mongoose");
const path = require("path");
const ejsMate = require("ejs-mate");
const methodOverride = require("method-override");
const session = require("express-session");


// ==========================================
// MONGODB SESSION STORE
// ==========================================

const mongoPackage = require("connect-mongo");

const MongoStore =
    mongoPackage.MongoStore ||
    mongoPackage.default ||
    mongoPackage;


// ==========================================
// IMPORT APPLICATION ROUTES
// ==========================================

const authRoutes = require("./routes/auth");
const productRoutes = require("./routes/products");
const inventoryRoutes = require("./routes/inventory");
const salesRoutes = require("./routes/sales");
const returnRoutes = require("./routes/returns");
const customerRoutes = require("./routes/customers");
const supplierRoutes = require("./routes/suppliers");
const purchaseRoutes = require("./routes/purchases");
const employeeRoutes = require("./routes/employees");
const reportExportRoutes = require("./routes/reportExports");
const reportRoutes = require("./routes/reports");


// Audit Log routes

const auditRoutes = require("./routes/audit");


// Offline Synchronization routes

const offlineRoutes = require("./routes/offline");


// Audit Log middleware

const auditMiddleware = require("./middleware/audit");


// ==========================================
// INITIALIZE EXPRESS APPLICATION
// ==========================================

const app = express();

const PORT = process.env.PORT || 3000;


// ==========================================
// CONFIGURE EJS
// ==========================================

app.engine("ejs", ejsMate);

app.set("view engine", "ejs");

app.set("views", path.join(__dirname, "views"));


// ==========================================
// APPLICATION MIDDLEWARE
// ==========================================

app.use(express.urlencoded({ extended: true }));

app.use(express.json());

app.use(methodOverride("_method"));

app.use(express.static(
    path.join(__dirname, "public")
));


// ==========================================
// SESSION CONFIGURATION
// ==========================================

app.use(session({

    name: "smallmart.sid",

    secret: process.env.SESSION_SECRET,

    resave: false,

    saveUninitialized: false,

    store: MongoStore.create({

        mongoUrl: process.env.MONGO_URI

    }),

    cookie: {

        httpOnly: true,

        sameSite: "lax",

        secure: false,

        maxAge: 1000 * 60 * 60 * 8

    }

}));


// ==========================================
// AUDIT LOG MIDDLEWARE
// ==========================================

// Must be registered after session middleware
// and before all application routes.

app.use(auditMiddleware);


// ==========================================
// HOME ROUTE
// ==========================================

app.get("/", (req, res) => {

    res.redirect("/login");

});


// ==========================================
// AUTHENTICATION ROUTES
// ==========================================

app.use("/", authRoutes);


// ==========================================
// PRODUCT MANAGEMENT
// ==========================================

app.use("/products", productRoutes);


// ==========================================
// INVENTORY MANAGEMENT
// ==========================================

app.use("/inventory", inventoryRoutes);


// ==========================================
// SALES AND POINT OF SALE
// ==========================================

app.use("/sales", salesRoutes);


// ==========================================
// RETURNS AND REFUNDS
// ==========================================

app.use("/returns", returnRoutes);


// ==========================================
// CUSTOMER AND LOYALTY MANAGEMENT
// ==========================================

app.use("/customers", customerRoutes);


// ==========================================
// SUPPLIER MANAGEMENT
// ==========================================

app.use("/suppliers", supplierRoutes);


// ==========================================
// PURCHASE ORDER MANAGEMENT
// ==========================================

app.use("/purchases", purchaseRoutes);


// ==========================================
// EMPLOYEE MANAGEMENT
// ==========================================

app.use("/employees", employeeRoutes);


// ==========================================
// REPORTS AND ANALYTICS
// ==========================================

// Export routes must be registered before
// the general reporting routes.

app.use("/reports/export", reportExportRoutes);

app.use("/reports", reportRoutes);


// ==========================================
// AUDIT LOG MANAGEMENT
// ==========================================

app.use("/audit", auditRoutes);


// ==========================================
// OFFLINE SYNCHRONIZATION
// ==========================================

// Allows authenticated cashiers to synchronize
// pending guest cash-sale transactions.

app.use("/offline", offlineRoutes);


// ==========================================
// HANDLE UNKNOWN ROUTES
// ==========================================

app.use((req, res) => {

    res.status(404).send("Page not found");

});


// ==========================================
// GLOBAL ERROR HANDLING
// ==========================================

app.use((error, req, res, next) => {

    console.error(error);

    if (res.headersSent) {

        return next(error);

    }

    res.status(500).send(
        "Something went wrong. Please try again."
    );

});


// ==========================================
// DATABASE CONNECTION AND SERVER STARTUP
// ==========================================

async function startServer() {

    try {

        await mongoose.connect(
            process.env.MONGO_URI
        );

        console.log(
            "MongoDB connected successfully"
        );

        app.listen(PORT, () => {

            console.log(
                `Server running at http://localhost:${PORT}`
            );

            console.log(
                "[SYSTEM] Small Mart Automation started"
            );

            console.log(
                "[AUDIT] Audit Log Middleware enabled"
            );

            console.log(
                "[OFFLINE] Offline Synchronization routes enabled"
            );

        });

    } catch (error) {

        console.error(
            "Server startup failed:",
            error
        );

        process.exit(1);

    }

}




startServer();
