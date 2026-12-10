import mongoose from "mongoose";

const pagoSchema = new mongoose.Schema({
  monto: { type: Number, required: true, min: 0 },
  fecha: { type: Date, required: true },
});

const cuotaSchema = new mongoose.Schema(
  {
    numero: { type: Number, required: true },
    monto: { type: Number, required: true },
    fechaVencimiento: { type: Date, required: true },
    pagada: { type: Boolean, default: false },
    fechaPago: { type: Date, default: null },
    pagos: { type: [pagoSchema], default: [] },
  },
  { _id: false }
);

const itemSchema = new mongoose.Schema(
  {
    producto: { type: mongoose.Schema.Types.ObjectId, ref: "Producto", required: true },
    nombre: { type: String, required: true },
    codigo: { type: String, required: true },
    cantidad: { type: Number, required: true, min: 1 },
  },
  { _id: false }
);

const ventaSchema = new mongoose.Schema(
  {
    cliente: { type: mongoose.Schema.Types.ObjectId, ref: "Cliente", required: true },
    items: { type: [itemSchema], required: true },
    precioVenta: { type: Number, required: true, min: 0 },
    costo: { type: Number, required: true, min: 0 },
    cantidadCuotas: { type: Number, required: true, min: 1 },
    tipoCuota: { type: String, enum: ["semanal", "quincenal", "mensual"], required: true },
    vendedor: { type: String, enum: ["Claudia", "Maxi"], required: true },
    fechaInicio: { type: Date, required: true },
    cuotas: { type: [cuotaSchema], default: [] },
    notas: { type: String, default: "" },
  },
  { timestamps: true }
);

export default mongoose.model("Venta", ventaSchema);