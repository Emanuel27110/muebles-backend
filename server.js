import dns from "dns";
dns.setServers(["8.8.8.8", "1.1.1.1"]);

import express from "express";
import mongoose from "mongoose";
import cors from "cors";
import dotenv from "dotenv";
import productosRoutes from "./routes/productos.js";
import clientesRoutes from "./routes/clientes.js";
import ventasRoutes from "./routes/ventas.js";
import tarjetasRoutes from "./routes/tarjetas.js";
import cajaRoutes from "./routes/caja.js";
import resumenRoutes from "./routes/resumen.js";

dotenv.config();

const app = express();

app.use(cors());
app.use(express.json());

app.get("/", (req, res) => {
  res.json({ mensaje: "API de Muebles funcionando" });
});

app.use("/api/productos", productosRoutes);
app.use("/api/clientes", clientesRoutes);
app.use("/api/ventas", ventasRoutes);
app.use("/api/tarjetas", tarjetasRoutes);
app.use("/api/caja", cajaRoutes);
app.use("/api/resumen", resumenRoutes);

const PORT = process.env.PORT || 5000;

mongoose
  .connect(process.env.MONGODB_URI)
  .then(() => {
    console.log("Conectado a MongoDB Atlas");
    app.listen(PORT, () => {
      console.log(`Servidor corriendo en http://localhost:${PORT}`);
    });
  })
  .catch((error) => {
    console.error("Error al conectar con MongoDB:", error.message);
    process.exit(1);
  });