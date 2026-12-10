import express from "express";
import Cliente from "../models/Cliente.js";

const router = express.Router();

// Listar clientes (búsqueda opcional por nombre o sobrenombre: /api/clientes?q=juan)
router.get("/", async (req, res) => {
  try {
    const { q } = req.query;
    const filtro = q
      ? {
          $or: [
            { nombre: { $regex: q, $options: "i" } },
            { sobrenombre: { $regex: q, $options: "i" } },
          ],
        }
      : {};
    const clientes = await Cliente.find(filtro).sort({ nombre: 1 });
    res.json(clientes);
  } catch (error) {
    res.status(500).json({ mensaje: error.message });
  }
});

// Obtener un cliente
router.get("/:id", async (req, res) => {
  try {
    const cliente = await Cliente.findById(req.params.id);
    if (!cliente) {
      return res.status(404).json({ mensaje: "Cliente no encontrado" });
    }
    res.json(cliente);
  } catch (error) {
    res.status(400).json({ mensaje: error.message });
  }
});

// Crear cliente
router.post("/", async (req, res) => {
  try {
    const { nombre, sobrenombre, dni, direccion, celular, ocupacion, garante } =
      req.body;
    const cliente = await Cliente.create({
      nombre,
      sobrenombre,
      dni,
      direccion,
      celular,
      ocupacion,
      garante,
    });
    res.status(201).json(cliente);
  } catch (error) {
    res.status(400).json({ mensaje: error.message });
  }
});

// Editar cliente
router.put("/:id", async (req, res) => {
  try {
    const { nombre, sobrenombre, dni, direccion, celular, ocupacion, garante } =
      req.body;
    const cliente = await Cliente.findByIdAndUpdate(
      req.params.id,
      { nombre, sobrenombre, dni, direccion, celular, ocupacion, garante },
      { new: true, runValidators: true }
    );
    if (!cliente) {
      return res.status(404).json({ mensaje: "Cliente no encontrado" });
    }
    res.json(cliente);
  } catch (error) {
    res.status(400).json({ mensaje: error.message });
  }
});

// Eliminar cliente
router.delete("/:id", async (req, res) => {
  try {
    const cliente = await Cliente.findByIdAndDelete(req.params.id);
    if (!cliente) {
      return res.status(404).json({ mensaje: "Cliente no encontrado" });
    }
    res.json({ mensaje: "Cliente eliminado" });
  } catch (error) {
    res.status(400).json({ mensaje: error.message });
  }
});

export default router;