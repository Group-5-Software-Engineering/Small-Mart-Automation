const Employee = require("../models/employee");
require("../models/role");

async function isLoggedIn(req, res, next) {
    try {
        if (!req.session.userId) {
            return res.redirect("/login");
        }

        const employee = await Employee.findById(
            req.session.userId
        ).populate("role");

        if (
            !employee ||
            employee.status !== "active" ||
            !employee.role
        ) {
            return req.session.destroy(() => {
                res.redirect("/login");
            });
        }

        req.user = employee;
        res.locals.currentUser = employee;

        next();

    } catch (error) {
        next(error);
    }
}

function authorize(...allowedRoles) {
    return (req, res, next) => {
        if (
            !req.user ||
            !allowedRoles.includes(req.user.role.name)
        ) {
            return res.status(403).send(
                "Access denied. You do not have permission."
            );
        }

        next();
    };
}

module.exports = {
    isLoggedIn,
    authorize
};