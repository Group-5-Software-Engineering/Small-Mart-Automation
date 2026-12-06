const Employee = require("../models/employee");
const bcrypt = require("bcryptjs");
require("../models/role");

exports.showLogin = (req, res) => {
    res.render("auth/login", {
        error: null
    });
};

exports.login = async (req, res, next) => {
    try {
        const { email, password } = req.body;

        if (
            typeof email !== "string" ||
            typeof password !== "string"
        ) {
            return res.status(400).render("auth/login", {
                error: "Please enter email and password."
            });
        }

        const employee = await Employee.findOne({
            email: email.toLowerCase().trim()
        }).select("+password").populate("role");

        if (
            !employee ||
            employee.status !== "active" ||
            !employee.role
        ) {
            return res.status(401).render("auth/login", {
                error: "Invalid email or password."
            });
        }

        const validPassword = await bcrypt.compare(
            password,
            employee.password
        );

        if (!validPassword) {
            return res.status(401).render("auth/login", {
                error: "Invalid email or password."
            });
        }

        req.session.regenerate((error) => {
            if (error) return next(error);

            req.session.userId = employee._id.toString();

            req.session.save((error) => {
                if (error) return next(error);

                res.redirect("/dashboard");
            });
        });

    } catch (error) {
        next(error);
    }
};

exports.logout = (req, res, next) => {
    req.session.destroy((error) => {
        if (error) return next(error);

        res.clearCookie("smallmart.sid");
        res.redirect("/login");
    });
};