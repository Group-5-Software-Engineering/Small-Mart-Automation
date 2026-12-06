const Product = require("../models/product");
const Employee = require("../models/employee");

exports.showDashboard = async (req, res, next) => {
    try {
        const role = req.user.role.name;

        const stats = {
            totalProducts: 0,
            totalStock: 0,
            lowStock: 0,
            activeEmployees: null
        };

        let lowStockProducts = [];

        // Retrieve inventory statistics
        if (role === "manager" ||
            role === "inventoryClerk") {

            stats.totalProducts =
                await Product.countDocuments({
                    status: "active"
                });

            const stockResult = await Product.aggregate([
                {
                    $match: {
                        status: "active"
                    }
                },
                {
                    $group: {
                        _id: null,
                        total: { $sum: "$quantity" }
                    }
                }
            ]);

            stats.totalStock =
                stockResult[0]?.total || 0;

            const lowStockFilter = {
                status: "active",
                $expr: {
                    $lte: [
                        "$quantity",
                        "$reorderThreshold"
                    ]
                }
            };

            stats.lowStock =
                await Product.countDocuments(
                    lowStockFilter
                );

            lowStockProducts = await Product.find(
                lowStockFilter
            ).sort({ quantity: 1 }).limit(10);
        }

        // Employee statistics are manager-only
        if (role === "manager") {
            stats.activeEmployees =
                await Employee.countDocuments({
                    status: "active"
                });
        }

        res.render("dashboard/index", {
            user: req.user,
            stats,
            lowStockProducts,
            activePage: "dashboard"
        });

    } catch (error) {
        next(error);
    }
};