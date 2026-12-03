const router = require('express').Router();
const { ObjectId } = require('mongodb');
const { getDb } = require('../db');
const { esIdValido, escaparRegex, manejarError } = require('../utils');

// Atajo para acceder a la colección "repartidores"
const col = () => getDb().collection('repartidores');

// READ: listar todos los repartidores
// Opcional: /api/repartidores?q=mario busca por nombre
router.get('/', async (req, res) => {
  try {
    const filtro = req.query.q
      ? { nombre: { $regex: escaparRegex(req.query.q), $options: 'i' } }
      : {};
    const repartidores = await col().find(filtro).sort({ nombre: 1 }).toArray();
    res.json(repartidores);
  } catch (e) {
    manejarError(res, e);
  }
});

// READ: obtener un repartidor por su _id
router.get('/:id', async (req, res) => {
  try {
    if (!esIdValido(req.params.id)) return res.status(400).json({ error: 'ID inválido' });
    const repartidor = await col().findOne({ _id: new ObjectId(req.params.id) });
    if (!repartidor) return res.status(404).json({ error: 'Repartidor no encontrado' });
    res.json(repartidor);
  } catch (e) {
    manejarError(res, e);
  }
});

// CREATE: registrar un repartidor nuevo
router.post('/', async (req, res) => {
  try {
    const { nombre, licencia, telefono, activo, zonas_asignadas } = req.body;
    const doc = { nombre, licencia, telefono, activo, zonas_asignadas };
    const r = await col().insertOne(doc);
    res.status(201).json({ _id: r.insertedId, ...doc });
  } catch (e) {
    manejarError(res, e);
  }
});

// UPDATE: modificar un repartidor existente
router.put('/:id', async (req, res) => {
  try {
    if (!esIdValido(req.params.id)) return res.status(400).json({ error: 'ID inválido' });
    const { nombre, licencia, telefono, activo, zonas_asignadas } = req.body;
    const r = await col().updateOne(
      { _id: new ObjectId(req.params.id) },
      { $set: { nombre, licencia, telefono, activo, zonas_asignadas } }
    );
    if (!r.matchedCount) return res.status(404).json({ error: 'Repartidor no encontrado' });
    res.json({ mensaje: 'Repartidor actualizado' });
  } catch (e) {
    manejarError(res, e);
  }
});

// DELETE: eliminar un repartidor (no permite borrar si tiene envíos o rutas asignadas)
router.delete('/:id', async (req, res) => {
  try {
    if (!esIdValido(req.params.id)) return res.status(400).json({ error: 'ID inválido' });
    const _id = new ObjectId(req.params.id);
    const db = getDb();
    const [envios, rutas] = await Promise.all([
      db.collection('envios').countDocuments({ id_repartidor: _id }),
      db.collection('rutas').countDocuments({ id_repartidor_asignado: _id })
    ]);
    if (envios + rutas > 0) {
      return res.status(409).json({
        error: `No se puede eliminar: tiene ${envios} envío(s) y ${rutas} ruta(s) asignados.`
      });
    }
    const r = await col().deleteOne({ _id });
    if (!r.deletedCount) return res.status(404).json({ error: 'Repartidor no encontrado' });
    res.json({ mensaje: 'Repartidor eliminado' });
  } catch (e) {
    manejarError(res, e);
  }
});

module.exports = router;