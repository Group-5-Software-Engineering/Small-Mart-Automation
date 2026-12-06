const supplierService = require("../services/supplierService");

// ==========================================
// SUPPLIER CONFIGURATION
// ==========================================

const PAYMENT_TERMS = [
    "Cash on Delivery",
    "Net 15",
    "Net 30",
    "Net 60",
    "Prepaid"
];

// ==========================================
// HELPER FUNCTIONS
// ==========================================

function isManager(user) {
    return user?.role?.name === "manager";
}

function isExpectedError(error) {
    const message = error.message || "";

    return [
        "Supplier information is required.",
        "Invalid employee ID.",
        "Active employee account is required.",
        "You are not authorized to perform this operation.",
        "Phone number must contain 10 to 15 digits.",
        "Invalid supplier lead time.",
        "Supplier name must contain 2 to 150 characters.",
        "Contact person cannot exceed 100 characters.",
        "Invalid supplier email address.",
        "Address cannot exceed 300 characters.",
        "Invalid supplier payment terms.",
        "Lead time must be a whole number between 0 and 365.",
        "Supplier notes cannot exceed 500 characters.",
        "Invalid supplied product list.",
        "Invalid supplied product ID.",
        "Duplicate supplied products are not allowed.",
        "One or more selected products do not exist.",
        "Invalid supplier ID.",
        "Supplier was not found.",
        "Supplier cannot be deactivated while open purchase orders exist.",
        "Supplier status changed. Please refresh and try again.",
        "Search query is too long.",
        "Invalid supplier status."
    ].includes(message);
}

function handleUnexpectedError(res, error) {
    console.error("Supplier controller error:", error);

    return res.status(500).send(
        "An unexpected supplier management error occurred."
    );
}

function normalizeFormData(body = {}) {
    let products = body.products ?? [];

    if (typeof products === "string") {
        products = products ? [products] : [];
    }

    return {
        name: body.name ?? "",
        contactPerson: body.contactPerson ?? "",
        phone: body.phone ?? "",
        email: body.email ?? "",
        address: body.address ?? "",
        products,
        paymentTerms: body.paymentTerms ?? "Net 30",
        leadTimeDays: body.leadTimeDays ?? 3,
        notes: body.notes ?? ""
    };
}

// Include inactive products already associated with
// a supplier so editing does not silently remove them.
async function getFormProducts(supplier = null) {
    const products =
        await supplierService.getAvailableProducts();

    if (!supplier) {
        return products;
    }

    const existingIds = new Set(
        products.map(product => String(product._id))
    );

    for (const product of supplier.products || []) {
        if (
            product &&
            product._id &&
            !existingIds.has(String(product._id))
        ) {
            products.push(product);
            existingIds.add(String(product._id));
        }
    }

    return products.sort((a, b) =>
        a.name.localeCompare(b.name)
    );
}

// ==========================================
// SUPPLIER DIRECTORY
// ==========================================

exports.index = async (req, res) => {
    try {
        const search = String(
            req.query.search ?? ""
        ).trim();

        const status = String(
            req.query.status ?? ""
        ).trim();

        const [suppliers, stats] = await Promise.all([
            supplierService.getSuppliers(search, status),
            supplierService.getSupplierStats()
        ]);

        const successMessages = {
            created: "Supplier registered successfully.",
            updated: "Supplier information updated successfully.",
            activated: "Supplier activated successfully.",
            deactivated: "Supplier deactivated successfully."
        };

        const successKey = String(
            req.query.success ?? ""
        );

        const success = Object.hasOwn(
            successMessages,
            successKey
        )
            ? successMessages[successKey]
            : null;

        return res.render("suppliers/index", {
            user: req.user,
            activePage: "suppliers",
            suppliers,
            stats,
            search,
            status,
            canManage: isManager(req.user),
            success,
            error: null
        });

    } catch (error) {
        if (isExpectedError(error)) {
            return res.status(400).send(error.message);
        }

        return handleUnexpectedError(res, error);
    }
};

// ==========================================
// SHOW SUPPLIER REGISTRATION FORM
// ==========================================

exports.showNewForm = async (req, res) => {
    try {
        const products = await getFormProducts();

        return res.render("suppliers/new", {
            user: req.user,
            activePage: "suppliers",
            products,
            paymentTerms: PAYMENT_TERMS,
            formData: normalizeFormData(),
            error: null
        });

    } catch (error) {
        return handleUnexpectedError(res, error);
    }
};

// ==========================================
// REGISTER SUPPLIER
// ==========================================

exports.createSupplier = async (req, res) => {
    const formData = normalizeFormData(req.body);

    try {
        await supplierService.registerSupplier(
            formData,
            req.user._id
        );

        return res.redirect(
            "/suppliers?success=created"
        );

    } catch (error) {
        if (
            !isExpectedError(error) &&
            error.name !== "ValidationError"
        ) {
            return handleUnexpectedError(res, error);
        }

        try {
            const products = await getFormProducts();

            return res.status(400).render(
                "suppliers/new",
                {
                    user: req.user,
                    activePage: "suppliers",
                    products,
                    paymentTerms: PAYMENT_TERMS,
                    formData,
                    error: isExpectedError(error)
                        ? error.message
                        : "Please check the supplier information."
                }
            );

        } catch (renderError) {
            return handleUnexpectedError(
                res,
                renderError
            );
        }
    }
};

// ==========================================
// SUPPLIER DETAILS
// ==========================================

exports.details = async (req, res) => {
    try {
        const supplier =
            await supplierService.getSupplierById(
                req.params.id
            );

        const purchaseOrders =
            await supplierService.getSupplierPurchaseHistory(
                supplier._id
            );

        const openStatuses = [
            "draft",
            "approved",
            "ordered",
            "partiallyReceived"
        ];

        const completedOrders = purchaseOrders.filter(
            order => order.status === "received"
        );

        const totalPurchaseCostCents =
            completedOrders.reduce(
                (sum, order) =>
                    sum + Math.round(order.totalCost * 100),
                0
            );

        const purchaseStats = {
            totalOrders: purchaseOrders.length,

            openOrders: purchaseOrders.filter(
                order => openStatuses.includes(order.status)
            ).length,

            completedOrders: completedOrders.length,

            cancelledOrders: purchaseOrders.filter(
                order => order.status === "cancelled"
            ).length,

            totalPurchaseCost:
                totalPurchaseCostCents / 100
        };

        return res.render("suppliers/details", {
            user: req.user,
            activePage: "suppliers",
            supplier,
            purchaseOrders,
            purchaseStats,
            canManage: isManager(req.user),
            error: null
        });

    } catch (error) {
        if (isExpectedError(error)) {
            return res.status(404).send(error.message);
        }

        return handleUnexpectedError(res, error);
    }
};

// ==========================================
// SHOW EDIT SUPPLIER FORM
// ==========================================

exports.showEditForm = async (req, res) => {
    try {
        const supplier =
            await supplierService.getSupplierById(
                req.params.id
            );

        const products = await getFormProducts(supplier);

        const formData = normalizeFormData({
            name: supplier.name,
            contactPerson: supplier.contactPerson,
            phone: supplier.phone,
            email: supplier.email,
            address: supplier.address,

            products: supplier.products.map(
                product => String(product._id)
            ),

            paymentTerms: supplier.paymentTerms,
            leadTimeDays: supplier.leadTimeDays,
            notes: supplier.notes
        });

        return res.render("suppliers/edit", {
            user: req.user,
            activePage: "suppliers",
            supplier,
            products,
            paymentTerms: PAYMENT_TERMS,
            formData,
            error: null
        });

    } catch (error) {
        if (isExpectedError(error)) {
            return res.status(404).send(error.message);
        }

        return handleUnexpectedError(res, error);
    }
};

// ==========================================
// UPDATE SUPPLIER
// ==========================================

exports.updateSupplier = async (req, res) => {
    const formData = normalizeFormData(req.body);

    try {
        await supplierService.updateSupplier(
            req.params.id,
            formData,
            req.user._id
        );

        return res.redirect(
            "/suppliers?success=updated"
        );

    } catch (error) {
        if (
            !isExpectedError(error) &&
            error.name !== "ValidationError"
        ) {
            return handleUnexpectedError(res, error);
        }

        if (
            error.message === "Supplier was not found." ||
            error.message === "Invalid supplier ID."
        ) {
            return res.status(404).send(error.message);
        }

        try {
            const supplier =
                await supplierService.getSupplierById(
                    req.params.id
                );

            const products =
                await getFormProducts(supplier);

            return res.status(400).render(
                "suppliers/edit",
                {
                    user: req.user,
                    activePage: "suppliers",
                    supplier,
                    products,
                    paymentTerms: PAYMENT_TERMS,
                    formData,
                    error: isExpectedError(error)
                        ? error.message
                        : "Please check the supplier information."
                }
            );

        } catch (renderError) {
            return handleUnexpectedError(
                res,
                renderError
            );
        }
    }
};

// ==========================================
// ACTIVATE OR DEACTIVATE SUPPLIER
// ==========================================

exports.toggleStatus = async (req, res) => {
    try {
        const supplier =
            await supplierService.toggleSupplierStatus(
                req.params.id,
                req.user._id
            );

        const success =
            supplier.status === "active"
                ? "activated"
                : "deactivated";

        return res.redirect(
            `/suppliers?success=${success}`
        );

    } catch (error) {
        if (!isExpectedError(error)) {
            return handleUnexpectedError(res, error);
        }

        try {
            const [suppliers, stats] = await Promise.all([
                supplierService.getSuppliers(),
                supplierService.getSupplierStats()
            ]);

            return res.status(400).render(
                "suppliers/index",
                {
                    user: req.user,
                    activePage: "suppliers",
                    suppliers,
                    stats,
                    search: "",
                    status: "",
                    canManage: isManager(req.user),
                    success: null,
                    error: error.message
                }
            );

        } catch (renderError) {
            return handleUnexpectedError(
                res,
                renderError
            );
        }
    }
};
