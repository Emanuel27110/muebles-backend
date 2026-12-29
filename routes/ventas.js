import express from "express";
import Venta from "../models/Venta.js";
import Producto from "../models/Producto.js";
import Cliente from "../models/Cliente.js";
import {
  decorarVenta,
  estaSaldada,
  pagosDe,
  recalcular,
  redondear,
  restanteDe,
} from "../utils/cuotas.js";

const router = express.Router();

const TIPOS = ["semanal", "quincenal", "mensual"];
const VENDEDORES = ["Claudia", "Maxi"];
const CAMPOS_CLIENTE =
  "nombre sobrenombre dni direccion celular ocupacion garante";

// Acepta "YYYY-MM-DD" (lo toma a mediodía para evitar líos de zona horaria) o una fecha ISO
function parseFecha(valor) {
  if (!valor) return null;
  const s = String(valor);
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T12:00:00`) : new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

function mismoDia(a, b) {
  return (
    new Date(a).toISOString().slice(0, 10) === new Date(b).toISOString().slice(0, 10)
  );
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
      pagos: [],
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
    res.json(ventas.map(decorarVenta));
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
    res.json(decorarVenta(venta));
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
    res.status(201).json(decorarVenta(ventaCompleta));
  } catch (error) {
    await devolverStock(descontados);
    res.status(400).json({ mensaje: error.message });
  }
});

// Editar un crédito
// Siempre se puede cambiar: vendedor, costo (invertido), fechaInicio
// Cambiar precioVenta, cantidadCuotas, tipoCuota o fechaPrimeraCuota recalcula todas las
// cuotas, y solo se permite si el crédito todavía no tiene pagos registrados.
router.put("/:id", async (req, res) => {
  try {
    const venta = await Venta.findById(req.params.id);
    if (!venta) {
      return res.status(404).json({ mensaje: "Crédito no encontrado" });
    }

    const {
      vendedor,
      precioVenta,
      costo,
      cantidadCuotas,
      tipoCuota,
      fechaInicio,
      fechaPrimeraCuota,
    } = req.body;

    const nuevoVendedor = vendedor ?? venta.vendedor;
    const nuevoPrecio =
      precioVenta !== undefined ? Number(precioVenta) : venta.precioVenta;
    const nuevoCosto = costo !== undefined ? Number(costo) : venta.costo;
    const nuevasCuotas =
      cantidadCuotas !== undefined ? Number(cantidadCuotas) : venta.cantidadCuotas;
    const nuevoTipo = tipoCuota ?? venta.tipoCuota;
    const nuevoInicio = fechaInicio ? parseFecha(fechaInicio) : venta.fechaInicio;
    const primeraActual = venta.cuotas[0] ? venta.cuotas[0].fechaVencimiento : null;
    const nuevaPrimera = fechaPrimeraCuota
      ? parseFecha(fechaPrimeraCuota)
      : primeraActual;

    // Validaciones
    if (!VENDEDORES.includes(nuevoVendedor)) {
      return res.status(400).json({ mensaje: "Vendedor inválido (Claudia o Maxi)" });
    }
    if (!(nuevoPrecio > 0)) {
      return res.status(400).json({ mensaje: "El precio de venta debe ser mayor a 0" });
    }
    if (!(nuevoCosto >= 0)) {
      return res.status(400).json({ mensaje: "El costo invertido no es válido" });
    }
    if (!Number.isInteger(nuevasCuotas) || nuevasCuotas < 1) {
      return res.status(400).json({ mensaje: "La cantidad de cuotas no es válida" });
    }
    if (!TIPOS.includes(nuevoTipo)) {
      return res.status(400).json({ mensaje: "Tipo de cuota inválido" });
    }
    if (!nuevoInicio) {
      return res.status(400).json({ mensaje: "La fecha de inicio no es válida" });
    }
    if (!nuevaPrimera) {
      return res.status(400).json({ mensaje: "La fecha de la primera cuota no es válida" });
    }

    const cambiaPlan =
      nuevoPrecio !== venta.precioVenta ||
      nuevasCuotas !== venta.cantidadCuotas ||
      nuevoTipo !== venta.tipoCuota ||
      (primeraActual && !mismoDia(nuevaPrimera, primeraActual));

    if (cambiaPlan) {
      const tienePagos = venta.cuotas.some((c) => pagosDe(c).length > 0);
      if (tienePagos) {
        return res.status(400).json({
          mensaje:
            "Este crédito ya tiene pagos registrados. Para cambiar el precio, las cuotas, el tipo o la fecha de la primera cuota, primero anulá los pagos desde Ver cuotas.",
        });
      }
      venta.cuotas = generarCuotas(
        nuevoPrecio,
        nuevasCuotas,
        nuevoTipo,
        nuevoInicio,
        nuevaPrimera
      );
      venta.markModified("cuotas");
    }

    venta.vendedor = nuevoVendedor;
    venta.precioVenta = nuevoPrecio;
    venta.costo = nuevoCosto;
    venta.cantidadCuotas = nuevasCuotas;
    venta.tipoCuota = nuevoTipo;
    venta.fechaInicio = nuevoInicio;

    await venta.save();
    const completa = await venta.populate("cliente", CAMPOS_CLIENTE);
    res.json(decorarVenta(completa));
  } catch (error) {
    res.status(400).json({ mensaje: error.message });
  }
});

// Eliminar un crédito (venta). Opcional: ?devolverStock=true devuelve los productos al stock
router.delete("/:id", async (req, res) => {
  try {
    const venta = await Venta.findById(req.params.id);
    if (!venta) {
      return res.status(404).json({ mensaje: "Crédito no encontrado" });
    }
    if (req.query.devolverStock === "true") {
      await devolverStock(
        venta.items.map((i) => ({ producto: i.producto, cantidad: i.cantidad }))
      );
    }
    await venta.deleteOne();
    res.json({ mensaje: "Crédito eliminado" });
  } catch (error) {
    res.status(400).json({ mensaje: error.message });
  }
});

// Registrar un pago
// body { monto, fecha? }                 -> paga ese monto empezando por la cuota que toca pagar
// body { completa: true, fecha? }        -> paga lo que falta de la cuota que toca pagar
// opcional: cuota: N                     -> empieza por esa cuota en vez de la próxima
// Si el monto supera lo que falta de la cuota, el resto pasa a las cuotas siguientes.
router.post("/:id/pagos", async (req, res) => {
  try {
    const venta = await Venta.findById(req.params.id);
    if (!venta) {
      return res.status(404).json({ mensaje: "Crédito no encontrado" });
    }

    const fecha = req.body.fecha ? parseFecha(req.body.fecha) : new Date();
    if (!fecha) {
      return res.status(400).json({ mensaje: "La fecha del pago no es válida" });
    }

    const pendientes = venta.cuotas
      .filter((c) => !estaSaldada(c))
      .sort((a, b) => a.numero - b.numero);
    if (pendientes.length === 0) {
      return res.status(400).json({ mensaje: "Este crédito ya está saldado" });
    }

    let objetivo = pendientes[0];
    if (
      req.body.cuota !== undefined &&
      req.body.cuota !== null &&
      req.body.cuota !== ""
    ) {
      objetivo = venta.cuotas.find((c) => c.numero === Number(req.body.cuota));
      if (!objetivo) {
        return res.status(404).json({ mensaje: "Cuota no encontrada" });
      }
      if (estaSaldada(objetivo)) {
        return res.status(400).json({ mensaje: "Esa cuota ya está pagada" });
      }
    }

    const monto = req.body.completa
      ? restanteDe(objetivo)
      : redondear(Number(req.body.monto));
    if (!(monto > 0)) {
      return res.status(400).json({ mensaje: "El monto debe ser mayor a 0" });
    }

    const deudaTotal = redondear(
      pendientes.reduce((acc, c) => acc + restanteDe(c), 0)
    );
    if (monto > deudaTotal + 0.005) {
      return res.status(400).json({
        mensaje: `El monto supera lo que debe el cliente (${deudaTotal})`,
      });
    }

    const orden = [objetivo, ...pendientes.filter((c) => c.numero > objetivo.numero)];
    let resto = monto;
    for (const c of orden) {
      if (resto <= 0.005) break;
      const aplicar = Math.min(resto, restanteDe(c));
      if (aplicar <= 0) continue;
      c.pagos.push({ monto: redondear(aplicar), fecha });
      recalcular(c);
      resto = redondear(resto - aplicar);
    }

    venta.markModified("cuotas");
    await venta.save();
    res.json(decorarVenta(venta));
  } catch (error) {
    res.status(400).json({ mensaje: error.message });
  }
});

// Anular un pago puntual de una cuota
router.delete("/:id/cuotas/:numero/pagos/:pagoId", async (req, res) => {
  try {
    const venta = await Venta.findById(req.params.id);
    if (!venta) {
      return res.status(404).json({ mensaje: "Crédito no encontrado" });
    }
    const cuota = venta.cuotas.find((c) => c.numero === Number(req.params.numero));
    if (!cuota) {
      return res.status(404).json({ mensaje: "Cuota no encontrada" });
    }
    const existe = cuota.pagos.some((p) => String(p._id) === req.params.pagoId);
    if (!existe) {
      return res.status(404).json({ mensaje: "Pago no encontrado" });
    }
    cuota.pagos.pull(req.params.pagoId);
    recalcular(cuota);
    venta.markModified("cuotas");
    await venta.save();
    res.json(decorarVenta(venta));
  } catch (error) {
    res.status(400).json({ mensaje: error.message });
  }
});

// Tilde de la cuota: pagada true -> paga lo que falta (fecha de hoy, o body.fecha)
//                    pagada false -> borra todos los pagos de esa cuota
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

    if (Boolean(req.body.pagada)) {
      if (!estaSaldada(cuota)) {
        const fecha = req.body.fecha ? parseFecha(req.body.fecha) : new Date();
        if (!fecha) {
          return res.status(400).json({ mensaje: "La fecha del pago no es válida" });
        }
        cuota.pagos.push({ monto: restanteDe(cuota), fecha });
        recalcular(cuota);
      }
    } else {
      cuota.pagos = [];
      cuota.pagada = false;
      cuota.fechaPago = null;
    }

    venta.markModified("cuotas");
    await venta.save();
    res.json(decorarVenta(venta));
  } catch (error) {
    res.status(400).json({ mensaje: error.message });
  }
});

// Reajustar la fecha de una cuota (botón +)
// body { dias: 5 }  o  { fecha: "2026-12-22" }
// desplazarSiguientes: true -> las cuotas que faltan quedan en la misma fecha de cada período:
//   mensual: el mismo día de cada mes / quincenal: cada 15 días / semanal: cada 7 días
//   (las cuotas ya pagadas no se tocan)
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

    cuota.fechaVencimiento = nuevaFecha;

    if (req.body.desplazarSiguientes) {
      for (const c of venta.cuotas) {
        if (c.numero > cuota.numero && !estaSaldada(c)) {
          c.fechaVencimiento = sumarPeriodo(
            nuevaFecha,
            venta.tipoCuota,
            c.numero - cuota.numero
          );
        }
      }
    }

    venta.markModified("cuotas");
    await venta.save();
    res.json(decorarVenta(venta));
  } catch (error) {
    res.status(400).json({ mensaje: error.message });
  }
});

export default router;