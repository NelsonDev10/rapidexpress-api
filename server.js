require('dotenv').config();
const express = require('express');
const path = require('path');
const { conectar } = require('./src/db');

const app = express();
app.use(express.json());

// Sirve el front-end (la carpeta "public")
app.use(express.static(path.join(__dirname, 'public')));

// Rutas de la API
app.use('/api/clientes', require('./src/routes/clientes'));
app.use('/api/repartidores', require('./src/routes/repartidores'));
app.use('/api/envios', require('./src/routes/envios'));
app.use('/api/busquedas', require('./src/routes/busquedas'));

const PORT = process.env.PORT || 3000;

conectar()
  .then(() => app.listen(PORT, () => console.log(`Servidor listo en http://localhost:${PORT}`)))
  .catch((err) => {
    console.error('No se pudo conectar a MongoDB:', err.message);
    process.exit(1);
  });