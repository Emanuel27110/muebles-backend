import express from "express";
import Venta from "../models/Venta.js";
import Producto from "../models/Producto.js";
import Cliente from "../models/Cliente.js";

const router = express.Router();

const TIPOS = ["semanal", "quincenal", "mensual"];
const VENDEDORES = ["Claudia", "Maxi"];
const CAMPOS_CLIENTE = "nombre dni direccion celular ocupacion garante";

// Acepta "YYYY-MM-DD" (lo toma a mediodía para evitar líos de zona horaria) o una fecha ISO
function parseFecha(valor) {
  if (!valor) return null;
  const s = String(valor);
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T12:00:00`) : new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

function sumarPeriodo(fecha, tipo, veces) {
  const d = new Date(fecha);
  if (tipo === "semanal") {
    d.setDate(d.getDate() + 7 * veces);
  } else if (tipo === "quincenal") {
    d.setDate(d.getDate() + 15 * veces);
  } else {
    const dia = d.getDate();
    d.setMonth(d.getMonth() + veces);
    if (d.getDate() !== dia) d.setDate(0); // ej: 31 de enero + 1 mes = 28/29 de febrero
  }
  return d;
}

function generarCuotas(precio, cantidad, tipo, fechaInicio, fechaPrimeraCuota) {
  const primera = fechaPrimeraCuota || sumarPeriodo(fechaInicio, tipo, 1);
  const montoBase = Math.floor((precio / cantidad) * 100) / 100;
  const cuotas = [];
  for (let i = 0; i < cantidad; i++) {
    const esUltima = i === cantidad - 1;
    const monto = esUltima
      ? Math.round((precio - montoBase * (cantidad - 1)) * 100) / 100
      : montoBase;
    cuotas.push({
      numero: i + 1,
      monto,
      fechaVencimiento: sumarPeriodo(primera, tipo, i),
      pagada: false,
      fechaPago: null,
    });
  }
  return cuotas;
}

async function devolverStock(descontados) {
  for (const d of descontados) {
    await Producto.findByIdAndUpdate(d.producto, { $inc: { stock: d.cantidad } });
  }
}

// Listar ventas (filtros opcionales: ?cliente=ID&vendedor=Maxi)
router.get("/", async (req, res) => {
  try {
    const filtro = {};
    if (req.query.cliente) filtro.cliente = req.query.cliente;
    if (req.query.vendedor) filtro.vendedor = req.query.vendedor;
    const ventas = await Venta.find(filtro)
      .populate("cliente", CAMPOS_CLIENTE)
      .sort({ createdAt: -1 });
    res.json(ventas);
  } catch (error) {
    res.status(500).json({ mensaje: error.message });
  }
});

// Obtener una venta
router.get("/:id", async (req, res) => {
  try {
    const venta = await Venta.findById(req.params.id).populate(
      "cliente",
      CAMPOS_CLIENTE
    );
    if (!venta) {
      return res.status(404).json({ mensaje: "Venta no encontrada" });
    }
    res.json(venta);
  } catch (error) {
    res.status(400).json({ mensaje: error.message });
  }
});

// Crear venta
router.post("/", async (req, res) => {
  const descontados = [];
  try {
    const {
      cliente,
      items,
      precioVenta,
      costo,
      cantidadCuotas,
      tipoCuota,
      vendedor,
      fechaInicio,
      fechaPrimeraCuota,
      notas,
    } = req.body;

    // Validaciones
    const clienteDoc = await Cliente.findById(cliente);
    if (!clienteDoc) {
      return res.status(400).json({ mensaje: "Cliente no encontrado" });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ mensaje: "Tenés que elegir al menos un producto" });
    }
    if (!(Number(precioVenta) > 0)) {
      return res.status(400).json({ mensaje: "El precio de venta debe ser mayor a 0" });
    }
    if (!(Number(costo) >= 0)) {
      return res.status(400).json({ mensaje: "El costo invertido no es válido" });
    }
    if (!Number.isInteger(Number(cantidadCuotas)) || Number(cantidadCuotas) < 1) {
      return res.status(400).json({ mensaje: "La cantidad de cuotas no es válida" });
    }
    if (!TIPOS.includes(tipoCuota)) {
      return res.status(400).json({ mensaje: "Tipo de cuota inválido" });
    }
    if (!VENDEDORES.includes(vendedor)) {
      return res.status(400).json({ mensaje: "Vendedor inválido (Claudia o Maxi)" });
    }

    const inicio = parseFecha(fechaInicio) || new Date();
    const primera = fechaPrimeraCuota ? parseFecha(fechaPrimeraCuota) : null;
    if (fechaPrimeraCuota && !primera) {
      return res.status(400).json({ mensaje: "La fecha de primera cuota no es válida" });
    }

    // Armar items con los datos del producto
    const itemsVenta = [];
    for (const item of items) {
      const cantidad = Number(item.cantidad);
      if (!Number.isInteger(cantidad) || cantidad < 1) {
        return res.status(400).json({ mensaje: "Cantidad de producto inválida" });
      }
      const producto = await Producto.findById(item.producto);
      if (!producto) {
        return res.status(400).json({ mensaje: "Un producto seleccionado no existe" });
      }
      itemsVenta.push({
        producto: producto._id,
        nombre: producto.nombre,
        codigo: producto.codigo,
        cantidad,
      });
    }

    // Descontar stock (si alguno no alcanza, se devuelve lo ya descontado)
    for (const item of itemsVenta) {
      const actualizado = await Producto.findOneAndUpdate(
        { _id: item.producto, stock: { $gte: item.cantidad } },
        { $inc: { stock: -item.cantidad } },
        { new: true }
      );
      if (!actualizado) {
        await devolverStock(descontados);
        return res
          .status(400)
          .json({ mensaje: `Stock insuficiente para "${item.nombre}"` });
      }
      descontados.push({ producto: item.producto, cantidad: item.cantidad });
    }

    const venta = await Venta.create({
      cliente,
      items: itemsVenta,
      precioVenta: Number(precioVenta),
      costo: Number(costo),
      cantidadCuotas: Number(cantidadCuotas),
      tipoCuota,
      vendedor,
      fechaInicio: inicio,
      cuotas: generarCuotas(
        Number(precioVenta),
        Number(cantidadCuotas),
        tipoCuota,
        inicio,
        primera
      ),
      notas: notas || "",
    });

    const ventaCompleta = await venta.populate("cliente", CAMPOS_CLIENTE);
    res.status(201).json(ventaCompleta);
  } catch (error) {
    await devolverStock(descontados);
    res.status(400).json({ mensaje: error.message });
  }
});

// Marcar / desmarcar una cuota como pagada: body { pagada: true }
router.patch("/:id/cuotas/:numero/pago", async (req, res) => {
  try {
    const venta = await Venta.findById(req.params.id);
    if (!venta) {
      return res.status(404).json({ mensaje: "Venta no encontrada" });
    }
    const cuota = venta.cuotas.find((c) => c.numero === Number(req.params.numero));
    if (!cuota) {
      return res.status(404).json({ mensaje: "Cuota no encontrada" });
    }
    const pagada = Boolean(req.body.pagada);
    cuota.pagada = pagada;
    cuota.fechaPago = pagada ? new Date() : null;
    await venta.save();
    res.json(venta);
  } catch (error) {
    res.status(400).json({ mensaje: error.message });
  }
});

// Reajustar la fecha de una cuota (botón +)
// body { dias: 5 }  o  { fecha: "2026-12-20" }
// opcional: desplazarSiguientes: true  (corre también las cuotas impagas que siguen)
router.patch("/:id/cuotas/:numero/fecha", async (req, res) => {
  try {
    const venta = await Venta.findById(req.params.id);
    if (!venta) {
      return res.status(404).json({ mensaje: "Venta no encontrada" });
    }
    const cuota = venta.cuotas.find((c) => c.numero === Number(req.params.numero));
    if (!cuota) {
      return res.status(404).json({ mensaje: "Cuota no encontrada" });
    }

    let nuevaFecha;
    if (req.body.dias !== undefined) {
      const dias = Number(req.body.dias);
      if (!Number.isFinite(dias)) {
        return res.status(400).json({ mensaje: "Cantidad de días inválida" });
      }
      nuevaFecha = new Date(cuota.fechaVencimiento);
      nuevaFecha.setDate(nuevaFecha.getDate() + dias);
    } else {
      nuevaFecha = parseFecha(req.body.fecha);
      if (!nuevaFecha) {
        return res.status(400).json({ mensaje: "Fecha inválida" });
      }
    }

    const deltaDias = Math.round(
      (nuevaFecha.getTime() - new Date(cuota.fechaVencimiento).getTime()) / 86400000
    );
    cuota.fechaVencimiento = nuevaFecha;

    if (req.body.desplazarSiguientes) {
      for (const c of venta.cuotas) {
        if (c.numero > cuota.numero && !c.pagada) {
          const f = new Date(c.fechaVencimiento);
          f.setDate(f.getDate() + deltaDias);
          c.fechaVencimiento = f;
        }
      }
    }

    await venta.save();
    res.json(venta);
  } catch (error) {
    res.status(400).json({ mensaje: error.message });
  }
});

export default router;