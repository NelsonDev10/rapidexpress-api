const router = require('express').Router();
const { ObjectId } = require('mongodb');
const { getDb } = require('../db');
const { esIdValido, idOpcional, manejarError } = require('../utils');

// Atajo para acceder a la colección "envios"
const col = () => getDb().collection('envios');

// READ: listar envíos con el nombre del cliente
// Opcional: /api/envios?estado=pendiente
router.get('/', async (req, res) => {
  try {
    const filtro = req.query.estado ? { estado: req.query.estado } : {};
    const envios = await col().aggregate([
      { $match: filtro },
      { $sort: { fecha_envio: -1 } },
      // Une cada envío con su cliente para mostrar el nombre
      { $lookup: { from: 'clientes', localField: 'id_cliente', foreignField: '_id', as: 'cliente' } },
      { $addFields: { cliente_nombre: { $arrayElemAt: ['$cliente.nombre_completo', 0] } } },
      { $project: { cliente: 0 } }
    ]).toArray();
    res.json(envios);
  } catch (e) {
    manejarError(res, e);
  }
});

// READ: obtener un envío por su _id
router.get('/:id', async (req, res) => {
  try {
    if (!esIdValido(req.params.id)) return res.status(400).json({ error: 'ID inválido' });
    const envio = await col().findOne({ _id: new ObjectId(req.params.id) });
    if (!envio) return res.status(404).json({ error: 'Envío no encontrado' });
    res.json(envio);
  } catch (e) {
    manejarError(res, e);
  }
});

// CREATE: registrar un envío nuevo
router.post('/', async (req, res) => {
  try {
    const { id_cliente, id_repartidor, id_ruta, codigo_rastreo, peso_kg, costo, direccion_destino } = req.body;
    const estado = req.body.estado || 'pendiente';

    if (!esIdValido(id_cliente)) return res.status(400).json({ error: 'Debes elegir un cliente válido' });

    const peso = Number(peso_kg);
    const precio = Number(costo);
    if (!Number.isFinite(peso) || !Number.isFinite(precio)) {
      return res.status(400).json({ error: 'El peso y el costo deben ser números' });
    }

    const ahora = new Date();
    const doc = {
      id_cliente: new ObjectId(id_cliente),
      id_repartidor: idOpcional(id_repartidor),
      id_ruta: idOpcional(id_ruta),
      codigo_rastreo,
      fecha_envio: ahora,
      fecha_entrega: estado === 'entregado' ? ahora : null,
      direccion_destino,
      peso_kg: peso,
      costo: precio,
      estado,
      historial_estados: [
        { estado, fecha: ahora, ubicacion: 'Centro de distribución', comentario: 'Envío registrado' }
      ]
    };
    const r = await col().insertOne(doc);
    res.status(201).json({ _id: r.insertedId, ...doc });
  } catch (e) {
    manejarError(res, e);
  }
});

// UPDATE: modificar un envío (si cambia el estado, se agrega al historial)
router.put('/:id', async (req, res) => {
  try {
    if (!esIdValido(req.params.id)) return res.status(400).json({ error: 'ID inválido' });
    const _id = new ObjectId(req.params.id);

    const actual = await col().findOne({ _id });
    if (!actual) return res.status(404).json({ error: 'Envío no encontrado' });

    const { id_cliente, id_repartidor, codigo_rastreo, peso_kg, costo, direccion_destino, estado } = req.body;
    if (!esIdValido(id_cliente)) return res.status(400).json({ error: 'Debes elegir un cliente válido' });

    const peso = Number(peso_kg);
    const precio = Number(costo);
    if (!Number.isFinite(peso) || !Number.isFinite(precio)) {
      return res.status(400).json({ error: 'El peso y el costo deben ser números' });
    }

    const set = {
      id_cliente: new ObjectId(id_cliente),
      id_repartidor: idOpcional(id_repartidor),
      codigo_rastreo,
      direccion_destino,
      peso_kg: peso,
      costo: precio,
      estado
    };
    const cambios = { $set: set };

    // Si el estado cambió, guardamos el cambio en el historial
    if (estado && estado !== actual.estado) {
      const ahora = new Date();
      set.fecha_entrega = estado === 'entregado' ? ahora : null;
      cambios.$push = {
        historial_estados: {
          estado,
          fecha: ahora,
          ubicacion: 'Actualizado desde la API',
          comentario: `Cambio de estado: ${actual.estado} a ${estado}`
        }
      };
    }

    await col().updateOne({ _id }, cambios);
    res.json({ mensaje: 'Envío actualizado' });
  } catch (e) {
    manejarError(res, e);
  }
});

// DELETE: eliminar un envío (no permite borrar si tiene pagos)
router.delete('/:id', async (req, res) => {
  try {
    if (!esIdValido(req.params.id)) return res.status(400).json({ error: 'ID inválido' });
    const _id = new ObjectId(req.params.id);
    const pagos = await getDb().collection('pagos').countDocuments({ id_envio: _id });
    if (pagos > 0) {
      return res.status(409).json({ error: `No se puede eliminar: el envío tiene ${pagos} pago(s) registrado(s).` });
    }
    const r = await col().deleteOne({ _id });
    if (!r.deletedCount) return res.status(404).json({ error: 'Envío no encontrado' });
    res.json({ mensaje: 'Envío eliminado' });
  } catch (e) {
    manejarError(res, e);
  }
});

module.exports = router;