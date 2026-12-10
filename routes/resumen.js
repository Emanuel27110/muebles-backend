import express from "express";
import Cliente from "../models/Cliente.js";
import Venta from "../models/Venta.js";

const router = express.Router();

// Cantidad de clientes y de créditos (ventas)
router.get("/", async (req, res) => {
  try {
    const [clientes, creditos] = await Promise.all([
      Cliente.countDocuments(),
      Venta.countDocuments(),
    ]);
    res.json({ clientes, creditos });
  } catch (error) {
    res.status(500).json({ mensaje: error.message });
  }
});

export default router;