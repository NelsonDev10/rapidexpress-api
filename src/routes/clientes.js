const router = require('express').Router();
const { ObjectId } = require('mongodb');
const { getDb } = require('../db');
const { esIdValido, escaparRegex, manejarError } = require('../utils');

// Atajo para acceder a la colección "clientes"
const col = () => getDb().collection('clientes');

// Crea el registro de auditoría que pide tu esquema (accion, fecha, usuario)
const auditar = (accion) => ({ accion, fecha: new Date(), usuario: 'api' });

// READ: listar todos los clientes
// Opcional: /api/clientes?q=maria busca por nombre
router.get('/', async (req, res) => {
  try {
    const filtro = req.query.q
      ? { nombre_completo: { $regex: escaparRegex(req.query.q), $options: 'i' } }
      : {};
    const clientes = await col().find(filtro).sort({ nombre_completo: 1 }).toArray();
    res.json(clientes);
  } catch (e) {
    manejarError(res, e);
  }
});

// READ: obtener un cliente por su _id
router.get('/:id', async (req, res) => {
  try {
    if (!esIdValido(req.params.id)) return res.status(400).json({ error: 'ID inválido' });
    const cliente = await col().findOne({ _id: new ObjectId(req.params.id) });
    if (!cliente) return res.status(404).json({ error: 'Cliente no encontrado' });
    res.json(cliente);
  } catch (e) {
    manejarError(res, e);
  }
});

// CREATE: registrar un cliente nuevo
router.post('/', async (req, res) => {
  try {
    const { nombre_completo, dui, telefono, correo, direccion } = req.body;
    const doc = {
      nombre_completo, dui, telefono, correo, direccion,
      auditoria: [auditar('registro')]
    };
    const r = await col().insertOne(doc);
    res.status(201).json({ _id: r.insertedId, ...doc });
  } catch (e) {
    manejarError(res, e);
  }
});

// UPDATE: modificar un cliente existente
router.put('/:id', async (req, res) => {
  try {
    if (!esIdValido(req.params.id)) return res.status(400).json({ error: 'ID inválido' });
    const { nombre_completo, dui, telefono, correo, direccion } = req.body;
    const r = await col().updateOne(
      { _id: new ObjectId(req.params.id) },
      {
        $set: { nombre_completo, dui, telefono, correo, direccion },
        $push: { auditoria: auditar('actualización') }
      }
    );
    if (!r.matchedCount) return res.status(404).json({ error: 'Cliente no encontrado' });
    res.json({ mensaje: 'Cliente actualizado' });
  } catch (e) {
    manejarError(res, e);
  }
});

// DELETE: eliminar un cliente (no permite borrar si tiene envíos)
router.delete('/:id', async (req, res) => {
  try {
    if (!esIdValido(req.params.id)) return res.status(400).json({ error: 'ID inválido' });
    const _id = new ObjectId(req.params.id);
    const envios = await getDb().collection('envios').countDocuments({ id_cliente: _id });
    if (envios > 0) {
      return res.status(409).json({ error: `No se puede eliminar: el cliente tiene ${envios} envío(s) registrado(s).` });
    }
    const r = await col().deleteOne({ _id });
    if (!r.deletedCount) return res.status(404).json({ error: 'Cliente no encontrado' });
    res.json({ mensaje: 'Cliente eliminado' });
  } catch (e) {
    manejarError(res, e);
  }
});

module.exports = router;