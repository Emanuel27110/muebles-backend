import mongoose from "mongoose";

const clienteSchema = new mongoose.Schema(
  {
    nombre: { type: String, required: true, trim: true },
    sobrenombre: { type: String, trim: true, default: "" },
    dni: { type: String, trim: true, default: "" },
    direccion: { type: String, trim: true, default: "" },
    celular: { type: String, trim: true, default: "" },
    ocupacion: { type: String, trim: true, default: "" },
    garante: { type: String, trim: true, default: "" },
  },
  { timestamps: true }
);

export default mongoose.model("Cliente", clienteSchema);