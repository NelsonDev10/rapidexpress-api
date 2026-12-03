const { ObjectId } = require('mongodb');

// Revisa que un texto sea un _id válido de MongoDB
const esIdValido = (id) =>
  typeof id === 'string' && ObjectId.isValid(id) && String(new ObjectId(id)) === id;

// Convierte un texto a ObjectId, o devuelve null si no es válido (para campos opcionales)
const idOpcional = (id) => (esIdValido(id) ? new ObjectId(id) : null);

// Evita que caracteres especiales rompan las búsquedas por texto
const escaparRegex = (t) => String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Convierte un valor de la URL a número, o undefined si viene vacío o inválido
const numero = (v) => {
  if (v === undefined || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

// Responde con un mensaje claro según el tipo de error de MongoDB
function manejarError(res, err) {
  console.error(err);
  if (err.code === 121) {
    return res.status(400).json({
      error: 'Los datos no cumplen las validaciones de la colección ($jsonSchema). Revisa los campos y sus formatos.',
      detalle: err.errInfo && err.errInfo.details
    });
  }
  if (err.code === 11000) {
    return res.status(409).json({ error: 'Ya existe un registro con ese valor único (DUI o código de rastreo).' });
  }
  res.status(500).json({ error: 'Error interno del servidor' });
}

module.exports = { esIdValido, idOpcional, escaparRegex, numero, manejarError };