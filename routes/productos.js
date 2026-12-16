import express from "express";
import Producto from "../models/Producto.js";

const router = express.Router();

// Listar productos (con búsqueda opcional por nombre o código: /api/productos?q=mesa)
router.get("/", async (req, res) => {
  try {
    const { q } = req.query;
    const filtro = q
      ? {
          $or: [
            { nombre: { $regex: q, $options: "i" } },
            { codigo: { $regex: q, $options: "i" } },
          ],
        }
      : {};
    const productos = await Producto.find(filtro).sort({ nombre: 1 });
    res.json(productos);
  } catch (error) {
    res.status(500).json({ mensaje: error.message });
  }
});

// Crear producto
router.post("/", async (req, res) => {
  try {
    const { nombre, codigo, stock } = req.body;
    const producto = await Producto.create({ nombre, codigo, stock });
    res.status(201).json(producto);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({ mensaje: "Ya existe un producto con ese código" });
    }
    res.status(400).json({ mensaje: error.message });
  }
});

// Editar producto (nombre y código)
router.put("/:id", async (req, res) => {
  try {
    const { nombre, codigo } = req.body;
    const producto = await Producto.findByIdAndUpdate(
      req.params.id,
      { nombre, codigo },
      { new: true, runValidators: true }
    );
    if (!producto) {
      return res.status(404).json({ mensaje: "Producto no encontrado" });
    }
    res.json(producto);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({ mensaje: "Ya existe un producto con ese código" });
    }
    res.status(400).json({ mensaje: error.message });
  }
});

// Sumar stock (botón +): body { cantidad: 5 }
router.patch("/:id/stock", async (req, res) => {
  try {
    const cantidad = Number(req.body.cantidad);
    if (!Number.isFinite(cantidad) || cantidad <= 0) {
      return res.status(400).json({ mensaje: "La cantidad debe ser un número mayor a 0" });
    }
    const producto = await Producto.findByIdAndUpdate(
      req.params.id,
      { $inc: { stock: cantidad } },
      { new: true }
    );
    if (!producto) {
      return res.status(404).json({ mensaje: "Producto no encontrado" });
    }
    res.json(producto);
  } catch (error) {
    res.status(400).json({ mensaje: error.message });
  }
});

// Restar stock (botón −): body { cantidad: 3 }
// No deja que el stock quede en negativo
router.patch("/:id/stock/restar", async (req, res) => {
  try {
    const cantidad = Number(req.body.cantidad);
    if (!Number.isFinite(cantidad) || cantidad <= 0) {
      return res.status(400).json({ mensaje: "La cantidad debe ser un número mayor a 0" });
    }
    const producto = await Producto.findOneAndUpdate(
      { _id: req.params.id, stock: { $gte: cantidad } },
      { $inc: { stock: -cantidad } },
      { new: true }
    );
    if (!producto) {
      const existente = await Producto.findById(req.params.id);
      if (!existente) {
        return res.status(404).json({ mensaje: "Producto no encontrado" });
      }
      return res.status(400).json({
        mensaje: `No se puede restar ${cantidad}: solo hay ${existente.stock} en stock`,
      });
    }
    res.json(producto);
  } catch (error) {
    res.status(400).json({ mensaje: error.message });
  }
});

// Eliminar producto
router.delete("/:id", async (req, res) => {
  try {
    const producto = await Producto.findByIdAndDelete(req.params.id);
    if (!producto) {
      return res.status(404).json({ mensaje: "Producto no encontrado" });
    }
    res.json({ mensaje: "Producto eliminado" });
  } catch (error) {
    res.status(400).json({ mensaje: error.message });
  }
});

export default router;