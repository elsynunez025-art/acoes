const express = require('express');
const mysql = require('mysql2/promise');
const bodyParser = require('body-parser');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const app = express(); // <-- Declarar app primero

app.use(express.static('public'));
app.use(cors()); // <-- Middleware de CORS

app.use(bodyParser.json());
app.use('/uploads', express.static('uploads'));

const port = 3000;

// Configuración de Multer para la subida de archivos
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        // Asegúrate de que esta carpeta exista en tu proyecto
        cb(null, 'uploads/');
    },
    filename: (req, file, cb) => {
        // Genera un nombre de archivo único para evitar colisiones
        cb(null, Date.now() + path.extname(file.originalname));
    }
});

const upload = multer({ storage: storage });

const dbConfig = {
    host: 'localhost',
    user: 'root', // Usuario confirmado
    password: '', // Contraseña confirmada
    database: 'matricula_db',
    port: 3306 // Puerto confirmado
};
const pool = mysql.createPool(dbConfig); 

app.use(cors());
app.use(bodyParser.json());
app.use('/uploads', express.static('uploads'));


// --- Función Auxiliar para Normalizar Valores ---
// Esta función ahora convierte `undefined` y cadenas vacías a `null`
function normalizeValue(value) {
    if (value === null || value === undefined || value === '') {
        return null;
    }
    return value;
}

// --- Endpoints para Matriculas ---

// Obtener todas las matriculas
app.get('/api/matriculas', async (req, res) => {
    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);
        const [rows] = await connection.execute('SELECT * FROM matriculas');
        res.json(rows);
    } catch (error) {
        console.error('Error al obtener matriculas:', error);
        res.status(500).json({ message: 'Error interno del servidor', error: error.message });
    } finally {
        if (connection) await connection.end();
    }
});

// Obtener una sola matricula por ID
app.get('/api/matriculas/:id', async (req, res) => {
    const { id } = req.params;
    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);
        const [rows] = await connection.execute('SELECT * FROM matriculas WHERE id = ?', [id]);
        if (rows.length === 0) {
            return res.status(404).json({ message: 'Matrícula no encontrada' });
        }
        res.json(rows[0]);
    } catch (error) {
        console.error('Error al obtener la matrícula:', error);
        res.status(500).json({ message: 'Error interno del servidor', error: error.message });
    } finally {
        if (connection) await connection.end();
    }
});

// Guardar una nueva matricula
app.post('/api/matriculas', upload.single('foto_estudiante'), async (req, res) => {
    const { 
        nombre, edad, fecha_nacimiento, identidad, grado, modalidad,
        enfermedad_si_no, enfermedad, medicamentos, escuela, otra_escuela,
        encargado, telefono, telefono_referencia, nombre_referencia,
        jefe_familia, otro_jefe,
        hermanos_json, // Cambiado de 'hermanos' a 'hermanos_json' para recibir el string JSON
        material_casa, material_techo, material_piso,
        colonia, numero_casa, sector, referencias
    } = req.body;

    const foto_url = req.file ? `/uploads/${req.file.filename}` : null;

    const fecha_solicitud = new Date().toISOString().split('T')[0];
    const estado = 'pendiente';

    let hermanos = [];
    if (hermanos_json) {
        try {
            hermanos = JSON.parse(hermanos_json);
        } catch (e) {
            console.error('Error al parsear hermanos_json:', e);
            return res.status(400).json({ message: 'Formato de hermanos_json inválido' });
        }
    }
    const num_hermanos_val = hermanos.length; 
    const seccion_val = null; 
    const jornada_val = null; 
    const maestro_asignado_val = null;

    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);
        await connection.beginTransaction();

        const [result] = await connection.execute(
            `INSERT INTO matriculas (
                nombre, edad, fecha_nacimiento, identidad, grado, modalidad,
                enfermedad_si_no, enfermedad, medicamentos, escuela, otra_escuela,
                encargado, telefono, telefono_referencia, nombre_referencia,
                jefe_familia, otro_jefe, num_hermanos,
                material_casa, material_techo, material_piso,
                colonia, numero_casa, sector, referencias,
                fecha_solicitud, estado, seccion, jornada, maestro_asignado, foto_url
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                normalizeValue(nombre),
                normalizeValue(edad),
                normalizeValue(fecha_nacimiento),
                normalizeValue(identidad),
                normalizeValue(grado),
                normalizeValue(modalidad),
                normalizeValue(enfermedad_si_no),
                normalizeValue(enfermedad),
                normalizeValue(medicamentos),
                normalizeValue(escuela),
                normalizeValue(otra_escuela),
                normalizeValue(encargado),
                normalizeValue(telefono),
                normalizeValue(telefono_referencia),
                normalizeValue(nombre_referencia),
                normalizeValue(jefe_familia),
                normalizeValue(otro_jefe),
                num_hermanos_val, 
                normalizeValue(material_casa),
                normalizeValue(material_techo),
                normalizeValue(material_piso),
                normalizeValue(colonia),
                normalizeValue(numero_casa),
                normalizeValue(sector),
                normalizeValue(referencias),
                fecha_solicitud,
                estado,
                seccion_val,
                jornada_val,
                maestro_asignado_val,
                foto_url
            ]
        );

        const matriculaId = result.insertId;

        if (hermanos && hermanos.length > 0) {
            for (const hermano of hermanos) {
                await connection.execute(
                    `INSERT INTO hermanos (
                        matricula_id, identidad_hermano, nombre_hermano,
                        escuela_hermano, grado_hermano, seccion_hermano, maestra_hermano
                    ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
                    [
                        matriculaId,
                        normalizeValue(hermano.identidad_hermano),
                        normalizeValue(hermano.nombre_hermano),
                        normalizeValue(hermano.escuela_hermano),
                        normalizeValue(hermano.grado_hermano),
                        normalizeValue(hermano.seccion_hermano),
                        normalizeValue(hermano.maestra_hermano)
                    ]
                );
            }
        }

        await connection.commit();
        res.status(201).json({ id: matriculaId, message: 'Matrícula y hermanos guardados exitosamente' });

    } catch (error) {
        if (connection) {
            await connection.rollback();
        }
        console.error('Error al guardar matrícula o hermanos:', error);
        res.status(500).json({ message: 'Error interno del servidor al guardar matrícula', error: error.message });
    } finally {
        if (connection) {
            await connection.end();
        }
    }
});

app.put('/api/matriculas/:id', async (req, res) => {
    const { id } = req.params;
    const updatedData = req.body;
    let connection;

    const validColumns = [
        'nombre', 'edad', 'fecha_nacimiento', 'identidad', 'grado', 'modalidad',
        'enfermedad_si_no', 'enfermedad', 'medicamentos', 'escuela', 'otra_escuela',
        'encargado', 'telefono', 'telefono_referencia', 'nombre_referencia',
        'jefe_familia', 'otro_jefe', 'num_hermanos',
        'material_casa', 'material_techo', 'material_piso',
        'colonia', 'numero_casa', 'sector', 'referencias',
        'fecha_solicitud', 'estado', 'seccion', 'jornada', 'maestro_asignado', 'foto_url'
    ];

    try {
        connection = await mysql.createConnection(dbConfig);
        await connection.beginTransaction();

        const updates = [];
        const params = [];
        let nombreMaestro = null;

        // Obtener datos actuales para comparar
        const [currentRows] = await connection.execute('SELECT grado, seccion, jornada, escuela, estado FROM matriculas WHERE id = ?', [id]);
        if (currentRows.length === 0) {
            await connection.rollback();
            return res.status(404).json({ message: 'Matrícula no encontrada' });
        }
        const current = currentRows[0];

        // Determinar valores para buscar maestro (prioriza datos actualizados)
        const grado = updatedData.grado || current.grado;
        const seccion = updatedData.seccion || current.seccion;
        const jornada = updatedData.jornada || current.jornada;
        const escuela = updatedData.escuela || current.escuela;
        const estado = updatedData.estado || current.estado;

        // Asignar maestro si el estado es 'Aceptado' y hay grado, seccion y jornada
        if (estado.toLowerCase() === 'aceptado' && grado && seccion && jornada && escuela) {
            const [maestroRows] = await connection.execute(
                `SELECT nombre FROM maestros WHERE escuela = ? AND grado = ? AND seccion = ? AND jornada = ? LIMIT 1`,
                [escuela, grado, seccion, jornada]
            );
            if (maestroRows.length > 0) {
                nombreMaestro = maestroRows[0].nombre;
                updates.push('maestro_asignado = ?');
                params.push(nombreMaestro);
            } else {
                console.warn('No se encontró maestro para la combinación escuela, grado, sección y jornada.');
                // Puedes decidir si asignas maestro_asignado = NULL o no actualizarlo
            }
        }

        // Agregar otros campos a actualizar
        for (const key in updatedData) {
            if (validColumns.includes(key) && updatedData.hasOwnProperty(key)) {
                if (key !== 'maestro_asignado') { // ya manejamos maestro_asignado arriba
                    updates.push(`${key} = ?`);
                    params.push(normalizeValue(updatedData[key]));
                }
            }
        }

        if (updates.length === 0) {
            await connection.rollback();
            return res.status(400).json({ message: 'No hay campos para actualizar' });
        }

        const query = `UPDATE matriculas SET ${updates.join(', ')} WHERE id = ?`;
        params.push(id);

        const [result] = await connection.execute(query, params);

        if (result.affectedRows === 0) {
            await connection.rollback();
            return res.status(404).json({ message: 'Matrícula no encontrada' });
        }

        await connection.commit();

        res.json({ 
            message: 'Matrícula actualizada exitosamente', 
            maestro_asignado: nombreMaestro 
        });
    } catch (error) {
        if (connection) {
            await connection.rollback();
        }
        console.error('Error al actualizar matrícula:', error);
        res.status(500).json({ message: 'Error interno del servidor al actualizar matrícula', error: error.message });
    } finally {
        if (connection) {
            await connection.end();
        }
    }
});

// Eliminar una matricula
app.delete('/api/matriculas/:id', async (req, res) => {
    const { id } = req.params;
    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);
        await connection.beginTransaction();

        await connection.execute('DELETE FROM hermanos WHERE matricula_id = ?', [id]);
        await connection.execute('DELETE FROM matriculas WHERE id = ?', [id]);
        
        await connection.commit();
        res.json({ message: 'Matrícula y hermanos asociados eliminados exitosamente' });
    } catch (error) {
        if (connection) {
            await connection.rollback();
        }
        console.error('Error al eliminar matrícula o hermanos:', error);
        res.status(500).json({ message: 'Error interno del servidor al eliminar matrícula', error: error.message });
    } finally {
        if (connection) {
            await connection.end();
        }
    }
});

// --- Endpoints para Hermanos ---

app.get('/api/hermanos', async (req, res) => {
    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);
        const [rows] = await connection.execute('SELECT * FROM hermanos');
        res.json(rows);
    } catch (error) {
        console.error('Error al obtener hermanos:', error);
        res.status(500).json({ message: 'Error interno del servidor', error: error.message });
    } finally {
        if (connection) await connection.end();
    }
});

// Obtener hermanos por matricula_id
app.get('/api/hermanos/matricula/:matricula_id', async (req, res) => {
    const { matricula_id } = req.params;
    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);
        const [rows] = await connection.execute('SELECT * FROM hermanos WHERE matricula_id = ?', [matricula_id]);
        res.json(rows);
    } catch (error) {
        console.error('Error al obtener hermanos por matricula_id:', error);
        res.status(500).json({ message: 'Error interno del servidor', error: error.message });
    } finally {
        if (connection) await connection.end();
    }
});

app.post('/api/hermanos', async (req, res) => {
    const { matricula_id, identidad_hermano, nombre_hermano, escuela_hermano, grado_hermano, seccion_hermano, maestra_hermano } = req.body;
    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);
        const [result] = await connection.execute(
            'INSERT INTO hermanos (matricula_id, identidad_hermano, nombre_hermano, escuela_hermano, grado_hermano, seccion_hermano, maestra_hermano) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [
                normalizeValue(matricula_id),
                normalizeValue(identidad_hermano), 
                normalizeValue(nombre_hermano), 
                normalizeValue(escuela_hermano), 
                normalizeValue(grado_hermano), 
                normalizeValue(seccion_hermano), 
                normalizeValue(maestra_hermano)
            ]
        );
        res.status(201).json({ id: result.insertId, message: 'Hermano guardado exitosamente' });
    } catch (error) {
        console.error('Error al guardar hermano:', error);
        res.status(500).json({ message: 'Error interno del servidor', error: error.message });
    } finally {
        if (connection) await connection.end();
    }
});

// --- Endpoints para Maestros ---

// GET: Obtener todos los maestros
app.get('/api/maestros', async (req, res) => {
    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);
        const [rows] = await connection.execute('SELECT * FROM maestros');
        res.json(rows);
    } catch (error) {
        console.error('Error al obtener maestros:', error);
        res.status(500).json({ message: 'Error interno del servidor', error: error.message });
    } finally {
        if (connection) await connection.end();
    }
});

// GET: Obtener un maestro por ID
app.get('/api/maestros/:id', async (req, res) => {
    const { id } = req.params;
    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);
        const [rows] = await connection.execute('SELECT * FROM maestros WHERE id = ?', [id]);
        if (rows.length === 0) {
            return res.status(404).json({ message: 'Maestro no encontrado' });
        }
        res.json(rows[0]);
    } catch (error) {
        console.error('Error al obtener maestro:', error);
        res.status(500).json({ message: 'Error interno del servidor', error: error.message });
    } finally {
        if (connection) await connection.end();
    }
});

// POST: Guardar un nuevo maestro y crear usuario automático
// POST: Guardar un nuevo maestro y crear usuario automático
app.post('/api/maestros', upload.single('foto'), async (req, res) => {
    const { nombre, escuela, grado, seccion, jornada, materias } = req.body;
    const foto_url = req.file ? `/uploads/${req.file.filename}` : null;
    // Eliminar duplicados
let materiasSet = new Set();
if (Array.isArray(materias)) {
    materias.forEach(m => {
        const trimmed = m.trim();
        if (trimmed !== "") materiasSet.add(trimmed);
    });
} else if (typeof materias === "string") {
    materias.split(",").forEach(m => {
        const trimmed = m.trim();
        if (trimmed !== "") materiasSet.add(trimmed);
    });
}
const materiasString = Array.from(materiasSet).join(", ");

console.log('Materias sin duplicados:', materiasString);

// Usar materiasString para guardar en la base de datos







    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);
        await connection.beginTransaction();

        // Insert maestro
        const [result] = await connection.execute(
            'INSERT INTO maestros (nombre, escuela, grado, seccion, jornada, materias, foto_url) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [
                normalizeValue(nombre), 
                normalizeValue(escuela), 
                normalizeValue(grado), 
                normalizeValue(seccion), 
                normalizeValue(jornada), 
                normalizeValue(materiasString), 
                normalizeValue(foto_url)
            ]
        );
        const maestroId = result.insertId;

        // Crear usuario automático (simulado, en un entorno real se usaría hashing de contraseñas)
        const usuario = nombre.toLowerCase().replace(/\s+/g, '');
        const password = usuario + Math.floor(100 + Math.random() * 900); // Contraseña simple generada

        // Asumiendo que tienes una tabla 'usuarios'
        await connection.execute(
            'INSERT INTO usuarios (maestro_id, usuario, password_hash, rol, creado_en) VALUES (?, ?, ?, "maestro", NOW())',
            [maestroId, usuario, password] // password_hash debería ser una contraseña hasheada
        );

        await connection.commit();
        res.status(201).json({
            maestro: { id: maestroId, nombre, escuela, grado, seccion, jornada, materias: materiasString, foto_url },
            usuario: { usuario, password }, // Solo para demostración, no enviar contraseñas en producción
            message: 'Maestro y usuario creados exitosamente'
        });

    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Error al guardar maestro:', error);
        res.status(500).json({ message: 'Error interno del servidor', error: error.message });
    } finally {
        if (connection) await connection.end();
    }
});

// PUT: Actualizar un maestro
app.put('/api/maestros/:id', upload.single('foto'), async (req, res) => {
    const { id } = req.params;
    const body = req.body;
    const foto_url = req.file ? `/uploads/${req.file.filename}` : null;

    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);
        const updates = [];
        const params = [];

        // Manejar 'materias' que puede venir como string o array
        if (body.hasOwnProperty('materias')) {
            const materiasString = (body.materias && Array.isArray(body.materias)) 
                ? body.materias.join(',') 
                : (typeof body.materias === "string" ? body.materias : null);
            updates.push('materias = ?');
            params.push(normalizeValue(materiasString));
            delete body.materias; // Eliminar del body para no procesarlo de nuevo
        }

        for (const key in body) {
            if (body.hasOwnProperty(key)) {
                updates.push(`${key} = ?`);
                params.push(normalizeValue(body[key]));
            }
        }

        if (foto_url) {
            updates.push('foto_url = ?');
            params.push(foto_url);
        } else if (body.hasOwnProperty('foto_url_existente')) {
            // Si no se sube nueva foto pero se envía 'foto_url_existente', mantenerla
            updates.push('foto_url = ?');
            params.push(normalizeValue(body.foto_url_existente));
        }


        if (updates.length === 0) {
            return res.status(400).json({ message: 'No hay campos para actualizar' });
        }

        const query = `UPDATE maestros SET ${updates.join(', ')} WHERE id = ?`;
        params.push(id);
        
        const [result] = await connection.execute(query, params);

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: 'Maestro no encontrado' });
        }
        res.json({ message: 'Maestro actualizado exitosamente' });
    } catch (error) {
        console.error('Error al actualizar maestro:', error);
        res.status(500).json({ message: 'Error interno del servidor al actualizar maestro', error: error.message });
    } finally {
        if (connection) {
            await connection.end();
        }
    }
});

// DELETE: Eliminar un maestro
app.delete('/api/maestros/:id', async (req, res) => {
    let connection;
    const { id } = req.params;
    try {
        connection = await mysql.createConnection(dbConfig);
        await connection.beginTransaction();

        // Eliminar usuario asociado al maestro (si existe)
        await connection.execute('DELETE FROM usuarios WHERE maestro_id = ?', [id]);

        // Eliminar el maestro
        const [result] = await connection.execute('DELETE FROM maestros WHERE id = ?', [id]);
        if (result.affectedRows === 0) {
            await connection.rollback();
            return res.status(404).json({ message: 'Maestro no encontrado' });
        }
        
        await connection.commit();
        res.json({ message: 'Maestro y usuario asociado eliminados exitosamente' });
    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Error al eliminar maestro:', error);
        res.status(500).json({ message: 'Error interno del servidor', error: error.message });
    } finally {
        if (connection) await connection.end();
    }
});

// --- Endpoints para Traslados ---

app.get('/api/traslados', async (req, res) => {
    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);
        const [rows] = await connection.execute('SELECT * FROM traslados');
        res.json(rows);
    } catch (error) {
        console.error('Error al obtener traslados:', error);
        res.status(500).json({ message: 'Error interno del servidor', error: error.message });
    } finally {
        if (connection) await connection.end();
    }
});

app.post('/api/traslados', async (req, res) => {
    const { matricula_id, fecha_solicitud, escuela_origen, grado_origen, seccion_origen, jornada_origen, maestro_origen, escuela_destino, grado_destino, seccion_destino, jornada_destino, motivo, estado } = req.body;
    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);
        const [result] = await connection.execute(
            'INSERT INTO traslados (matricula_id, fecha_solicitud, escuela_origen, grado_origen, seccion_origen, jornada_origen, maestro_origen, escuela_destino, grado_destino, seccion_destino, jornada_destino, motivo, estado) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [
                normalizeValue(matricula_id),
                normalizeValue(fecha_solicitud),
                normalizeValue(escuela_origen),
                normalizeValue(grado_origen),
                normalizeValue(seccion_origen),
                normalizeValue(jornada_origen),
                normalizeValue(maestro_origen),
                normalizeValue(escuela_destino),
                normalizeValue(grado_destino),
                normalizeValue(seccion_destino), // Puede ser null inicialmente
                normalizeValue(jornada_destino), // Puede ser null inicialmente
                normalizeValue(motivo),
                normalizeValue(estado)
            ]
        );
        res.status(201).json({ id: result.insertId, message: 'Traslado guardado exitosamente' });
    } catch (error) {
        console.error('Error al guardar traslado:', error);
        res.status(500).json({ message: 'Error interno del servidor', error: error.message });
    } finally {
        if (connection) await connection.end();
    }
});

// Aceptar un traslado y actualizar la matrícula del alumno

// Eliminar un traslado
app.delete('/api/traslados/:id', async (req, res) => {
    let connection;
    const { id } = req.params;
    try {
        connection = await mysql.createConnection(dbConfig);
        const [result] = await connection.execute('DELETE FROM traslados WHERE id = ?', [id]);
        if (result.affectedRows === 0) {
            return res.status(404).json({ message: 'Traslado no encontrado' });
        }
        res.json({ message: 'Traslado eliminado exitosamente' });
    } catch (error) {
        console.error('Error al eliminar traslado:', error);
        res.status(500).json({ message: 'Error interno del servidor', error: error.message });
    } finally {
        if (connection) await connection.end();
    }
});

// --- Endpoints para Retiros ---

app.get('/api/retiros', async (req, res) => {
    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);
        const [rows] = await connection.execute('SELECT * FROM retiros');
        res.json(rows);
    } catch (error) {
        console.error('Error al obtener retiros:', error);
        res.status(500).json({ message: 'Error interno del servidor', error: error.message });
    } finally {
        if (connection) await connection.end();
    }
});

app.post('/api/retiros', async (req, res) => {
    const { matricula_id, identidad_alumno, nombre_alumno, fecha_solicitud, escuela_origen, grado_origen, seccion_origen, jornada_origen, motivo, estado } = req.body;
    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);
        const [result] = await connection.execute(
            'INSERT INTO retiros (matricula_id, identidad_alumno, nombre_alumno fecha_solicitud, escuela_origen, grado_origen, seccion_origen, jornada_origen, motivo, estado) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [
                normalizeValue(matricula_id),
                normalizeValue(identidad_alumno),
                normalizeValue(nombre_alumno),
                normalizeValue(fecha_solicitud),
                normalizeValue(escuela_origen),
                normalizeValue(grado_origen),
                normalizeValue(seccion_origen),
                normalizeValue(jornada_origen),
                normalizeValue(motivo),
                normalizeValue(estado)
            ]
        );
        res.status(201).json({ id: result.insertId, message: 'Retiro guardado exitosamente' });
    } catch (error) {
        console.error('Error al guardar retiro:', error);
        res.status(500).json({ message: 'Error interno del servidor', error: error.message });
    } finally {
        if (connection) await connection.end();
    }
});

// ... (código existente) ...

app.put('/api/retiros/:id', async (req, res) => {
    const { id } = req.params;
    const body = req.body;
    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);
        await connection.beginTransaction(); // Iniciar transacción

        const updates = [];
        const params = [];

        for (const key in body) {
            if (body.hasOwnProperty(key)) {
                updates.push(`${key} = ?`);
                params.push(normalizeValue(body[key]));
            }
        }
        
        if (updates.length === 0) {
            await connection.rollback(); // Revertir si no hay actualizaciones
            return res.status(400).json({ message: 'No hay campos para actualizar' });
        }

        const query = `UPDATE retiros SET ${updates.join(', ')} WHERE id = ?`;
        params.push(id);

        const [result] = await connection.execute(query, params);
        
        if (result.affectedRows === 0) {
            await connection.rollback(); // Revertir si no se encontró el retiro
            return res.status(404).json({ message: 'Retiro no encontrado' });
        }

        // --- Lógica adicional para actualizar la matrícula ---
        if (body.estado && body.estado.toLowerCase() === 'aceptado') { // Asume que 'aceptado' es el estado final
            const [retiroInfo] = await connection.execute('SELECT matricula_id FROM retiros WHERE id = ?', [id]);
            if (retiroInfo.length > 0) {
                const matriculaId = retiroInfo[0].matricula_id;
                // Actualizar el estado de la matrícula a 'retirado' o similar
                await connection.execute(
                    `UPDATE matriculas SET estado = 'retirado' WHERE id = ?`,
                    [matriculaId]
                );
            }
        }
        // --- Fin de lógica adicional ---

        await connection.commit(); // Confirmar transacción
        res.json({ message: 'Retiro actualizado exitosamente' });
    } catch (error) {
        if (connection) {
            await connection.rollback(); // Revertir en caso de error
        }
        console.error('Error al actualizar retiro:', error);
        res.status(500).json({ message: 'Error interno del servidor al actualizar retiro', error: error.message });
    } finally {
        if (connection) {
            await connection.end();
        }
    }
});

// Eliminar un retiro
app.delete('/api/retiros/:id', async (req, res) => {
    let connection;
    const { id } = req.params;
    try {
        connection = await mysql.createConnection(dbConfig);
        const [result] = await connection.execute('DELETE FROM retiros WHERE id = ?', [id]);
        if (result.affectedRows === 0) {
            return res.status(404).json({ message: 'Retiro no encontrado' });
        }
        res.json({ message: 'Retiro eliminado exitosamente' });
    } catch (error) {
        console.error('Error al eliminar retiro:', error);
        res.status(500).json({ message: 'Error interno del servidor', error: error.message });
    } finally {
        if (connection) await connection.end();
    }
});

// --- Endpoints para Autenticación de Maestros (Simulado) ---








// --- Endpoint Login Maestro ---
// --- Endpoint Login Maestro ---
app.post('/api/maestro-login', async (req, res) => {
    const { usuario, password } = req.body;
    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);
        const [rows] = await connection.execute(
            'SELECT m.*, u.usuario, u.password_hash, u.rol FROM maestros m JOIN usuarios u ON m.id = u.maestro_id WHERE u.usuario = ?',
            [usuario]
        );

        if (rows.length === 0) {
            return res.status(401).json({ message: 'Usuario o contraseña incorrectos' });
        }

        const maestro = rows[0];

        // Comparar con password_hash (texto plano por ahora)
        if (password === maestro.password_hash) {
            delete maestro.password_hash; // nunca enviar la contraseña al frontend
            return res.json({ message: 'Login exitoso', maestro });
        } else {
            return res.status(401).json({ message: 'Usuario o contraseña incorrectos' });
        }

    } catch (error) {
        console.error('Error en el login del maestro:', error);
        res.status(500).json({ message: 'Error interno del servidor', error: error.message });
    } finally {
        if (connection) await connection.end();
    }
});


// --- Endpoints para Clases y Estudiantes ---
// Obtener clases de un maestro
// Obtener clases de un maestro (guía o asignado)
app.get('/api/maestros/:id/clases', async (req, res) => {
    const maestroId = req.params.id;
    let connection;

    try {
        connection = await mysql.createConnection(dbConfig);

        const [rows] = await connection.execute(
            `SELECT c.id, c.materia, c.grado, c.seccion, c.jornada, 
                    mg.nombre AS maestro_guia,
                    ma.nombre AS maestro_asignado
             FROM clases c
             JOIN maestros mg ON c.maestro_guia_id = mg.id
             JOIN maestros ma ON c.maestro_asignado_id = ma.id
             WHERE c.maestro_guia_id = ? OR c.maestro_asignado_id = ?`,
            [maestroId, maestroId]
        );

        res.json(rows);
    } catch (error) {
        console.error("Error al obtener clases del maestro:", error);
        res.status(500).json({ message: "Error interno del servidor", error: error.message });
    } finally {
        if (connection) await connection.end();
    }
});


// Obtener estudiantes de una clase
app.get('/api/clases/:id/estudiantes', async (req, res) => {
    const { id } = req.params;
    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);
        const [rows] = await connection.execute(
            `SELECT ma.id as matricula_id, ma.nombre, ma.grado, ma.seccion, ma.jornada
             FROM matriculas ma
             JOIN clases c ON ma.grado = c.grado AND ma.seccion = c.seccion AND ma.jornada = c.jornada
             WHERE c.id = ?`,
            [id]
        );
        res.json(rows);
    } catch (error) {
        console.error('Error al obtener estudiantes de la clase:', error);
        res.status(500).json({ message: 'Error interno del servidor', error: error.message });
    } finally {
        if (connection) await connection.end();
    }
});

// --- Endpoints para Asistencias ---
app.post('/api/asistencias', async (req, res) => {
    const { matricula_id, clase_id, fecha, presente } = req.body;
    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);
        await connection.execute(
            `INSERT INTO asistencias (matricula_id, clase_id, fecha, presente)
             VALUES (?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE presente = VALUES(presente)`,
            [matricula_id, clase_id, fecha, presente]
        );
        res.json({ message: 'Asistencia guardada exitosamente' });
    } catch (error) {
        console.error('Error al guardar asistencia:', error);
        res.status(500).json({ message: 'Error interno del servidor', error: error.message });
    } finally {
        if (connection) await connection.end();
    }
});

// --- Endpoints para Notas ---
app.post('/api/notas', async (req, res) => {
    const { matricula_id, clase_id, parcial, nota } = req.body;
    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);
        await connection.execute(
            `INSERT INTO notas (matricula_id, clase_id, parcial, nota)
             VALUES (?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE nota = VALUES(nota)`,
            [matricula_id, clase_id, parcial, nota]
        );
        res.json({ message: 'Nota guardada exitosamente' });
    } catch (error) {
        console.error('Error al guardar nota:', error);
        res.status(500).json({ message: 'Error interno del servidor', error: error.message });
    } finally {
        if (connection) await connection.end();
    }
});
// --- Endpoint para obtener promedios y estado de los alumnos ---
app.get('/api/promedios/:clase_id', async (req, res) => {
    const { clase_id } = req.params;
    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);
        const [rows] = await connection.execute(
            `SELECT 
                n.matricula_id,
                m.nombre AS estudiante,
                c.materia,
                c.grado,
                c.seccion,
                c.jornada,
                AVG(n.nota) AS promedio,
                CASE 
                    WHEN AVG(n.nota) >= 70 THEN 'Aprobado'
                    ELSE 'Reprobado'
                END AS estado
            FROM notas n
            JOIN matriculas m ON n.matricula_id = m.id
            JOIN clases c ON n.clase_id = c.id
            WHERE n.clase_id = ?
            GROUP BY n.matricula_id, n.clase_id`,
            [clase_id]
        );
        res.json(rows);
    } catch (error) {
        console.error('Error al obtener promedios:', error);
        res.status(500).json({ message: 'Error interno del servidor', error: error.message });
    } finally {
        if (connection) await connection.end();
    }
});

// Ruta para obtener todos los estudiantes asignados a un maestro guíaolimpia
app.get('/api/maestros/:id/estudiantes', async (req, res) => {
  const maestroId = req.params.id;
  try {
    // 1. Buscar nombre del maestro
    const [maestro] = await pool.query('SELECT nombre FROM maestros WHERE id = ?', [maestroId]);
    if (maestro.length === 0) {
      return res.status(404).json({ message: 'Maestro no encontrado' });
    }
    const nombreMaestro = maestro[0].nombre;

    // 2. Traer estudiantes asignados a ese maestro
    const [rows] = await pool.query(
      'SELECT * FROM matriculas WHERE maestro_asignado = ?',
      [nombreMaestro]
    );

    res.json(rows);
  } catch (error) {
    console.error('Error al obtener estudiantes:', error);
    res.status(500).json({ error: 'Error interno del servidor.' });
  }
});















    // --- Función Auxiliar para Normalizar Valores ---
// Esta función ahora convierte `undefined` y cadenas vacías a `null`
function normalizeValue(value) {
    if (value === undefined || value === '') {
        return null;
    }
    return value;
}

// --- Endpoints de Clases ---

// Nuevo endpoint para agregar una clase
app.post('/api/clases', async (req, res) => {
    const { maestro_id, maestro_guia_id, materia, grado, seccion, jornada } = req.body;
    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);
        const [result] = await connection.execute(
            `INSERT INTO clases (maestro_id, maestro_guia_id, maestro_asignado_id, materia, grado, seccion, jornada) 
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [maestro_id, maestro_guia_id, maestro_id, materia, grado, seccion, jornada]
        );
        res.status(201).json({ id: result.insertId, message: 'Clase agregada exitosamente' });
    } catch (error) {
        console.error('Error al agregar clase:', error);
        res.status(500).json({ message: 'Error interno del servidor', error: error.message });
    } finally {
        if (connection) await connection.end();
    }
});





// Endpoint para eliminar una clase
app.delete('/api/clases/:id', async (req, res) => {
    const claseId = req.params.id;
    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);
        const [result] = await connection.execute(
            'DELETE FROM clases WHERE id = ?',
            [claseId]
        );
        if (result.affectedRows === 0) {
            return res.status(404).json({ message: 'Clase no encontrada.' });
        }
        res.json({ message: 'Clase eliminada correctamente.' });
    } catch (error) {
        console.error('Error al eliminar clase:', error);
        res.status(500).json({ message: 'Error interno del servidor', error: error.message });
    } finally {
        if (connection) await connection.end();
    }
});


// --- Endpoints de Notas ---

app.put('/api/clases/:id/notas', async (req, res) => {
    const claseId = req.params.id;
    const { estudiante_id, parcial1, parcial2, parcial3, parcial4, examen, maestro_id } = req.body;

    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);

        // Verificar si el maestro_id es el asignado
        const [rows] = await connection.execute(
            `SELECT maestro_asignado_id FROM clases WHERE id = ?`,
            [claseId]
        );

        if (rows.length === 0) {
            return res.status(404).json({ message: "Clase no encontrada" });
        }

        if (rows[0].maestro_asignado_id != maestro_id) {
            return res.status(403).json({ message: "No tienes permiso para editar estas notas" });
        }

        await connection.beginTransaction();

        const notas = [
            { parcial: 'parcial1', nota: parcial1 },
            { parcial: 'parcial2', nota: parcial2 },
            { parcial: 'parcial3', nota: parcial3 },
            { parcial: 'parcial4', nota: parcial4 },
            { parcial: 'examen', nota: examen }
        ];

        for (const nota of notas) {
            await connection.execute(
                `INSERT INTO notas (matricula_id, clase_id, parcial, nota, ultima_edicion_por)
                 VALUES (?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE nota = VALUES(nota), ultima_edicion_por = VALUES(ultima_edicion_por)`,
                [estudiante_id, claseId, nota.parcial, normalizeValue(nota.nota), maestro_id]
            );
        }

        await connection.commit();
        res.json({ message: "Notas actualizadas correctamente" });

    } catch (error) {
        if (connection) await connection.rollback();
        console.error("Error al guardar notas:", error);
        res.status(500).json({ message: "Error interno del servidor", error: error.message });
    } finally {
        if (connection) await connection.end();
    }
});

// Endpoint para obtener las notas de un estudiante en una clase
app.get('/api/clases/:clase_id/notas_estudiante/:matricula_id', async (req, res) => {
    const { clase_id, matricula_id } = req.params;
    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);
        // Selecciona todas las entradas de notas para ese estudiante y clase
        const [rows] = await connection.execute(
            'SELECT parcial, nota FROM notas WHERE clase_id = ? AND matricula_id = ?',
            [clase_id, matricula_id]
        );
        res.json(rows);
    } catch (error) {
        console.error('Error al obtener notas del estudiante por clase:', error);
        res.status(500).json({ message: 'Error interno del servidor', error: error.message });
    } finally {
        if (connection) await connection.end();
    }
});


// --- Endpoints de Asistencias ---

// Nuevo endpoint para guardar/actualizar múltiples asistencias
app.post('/api/asistencias-multiple', async (req, res) => {
    const asistencias = req.body;
    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);
        await connection.beginTransaction();

        for (const asist of asistencias) {
            await connection.execute(
                `INSERT INTO asistencias (estudiante_id, clase_id, fecha, presente)
                 VALUES (?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE presente = VALUES(presente)`,
                [asist.estudiante_id, asist.clase_id, asist.fecha, asist.presente]
            );
        }

        await connection.commit();
        res.json({ message: "Asistencias guardadas exitosamente" });

    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Error al guardar asistencias:', error);
        res.status(500).json({ message: 'Error interno del servidor', error: error.message });
    } finally {
        if (connection) await connection.end();
    }
});




// ==========================================================
// == NUEVOS ENDPOINTS PARA MAESTROS Y SUS CLASES ==========
// ==========================================================

// Endpoint de login para maestros
app.post('/api/maestro-login', async (req, res) => {
    const { usuario, password } = req.body;
    let connection;
    try {
        connection = await pool.getConnection();
        const [rows] = await connection.execute(
            `SELECT m.id, m.nombre, m.usuario, JSON_ARRAYAGG(
                JSON_OBJECT('id', c.id, 'nombre', c.nombre_clase, 'grado', c.grado, 'seccion', c.seccion)
            ) AS clases
             FROM maestros m
             LEFT JOIN clases c ON m.id = c.maestro_id
             WHERE m.usuario = ? AND m.password = ?
             GROUP BY m.id`,
            [usuario, password]
        );
        if (rows.length > 0) {
            const maestro = rows[0];
            if (!maestro.clases || maestro.clases[0].id === null) {
                maestro.clases = [];
            }
            res.status(200).json(maestro);
        } else {
            res.status(401).json({ message: "Credenciales incorrectas" });
        }
    } catch (error) {
        console.error('Error en el login del maestro:', error);
        res.status(500).json({ message: 'Error interno del servidor', error: error.message });
    } finally {
        if (connection) await connection.release();
    }
});

// Endpoint para obtener los estudiantes de una clase específica
app.get('/api/clases/:claseId/estudiantes', async (req, res) => {
    const claseId = req.params.claseId;
    let connection;
    try {
        connection = await pool.getConnection();
        const [rows] = await connection.execute(
            `SELECT e.id, e.nombre_completo, e.grado, e.seccion
             FROM estudiantes e
             WHERE e.clase_id = ?`,
            [claseId]
        );
        res.status(200).json(rows);
    } catch (error) {
        console.error('Error al obtener estudiantes por clase:', error);
        res.status(500).json({ message: 'Error interno del servidor', error: error.message });
    } finally {
        if (connection) await connection.release();
    }
});
// Nuevo endpoint: maestro guía agrega clase sin elegir grado/sección/jornada
app.post('/api/maestros/:id/agregar-clase', async (req, res) => {
    const { id } = req.params; // id del maestro
    const { materia } = req.body; // nombre de la clase

    if (!materia) {
        return res.status(400).json({ message: "El nombre de la clase es obligatorio." });
    }

    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);

        // Buscar datos del maestro
        const [maestroRows] = await connection.execute(
            'SELECT id, grado, seccion, jornada FROM maestros WHERE id = ?',
            [id]
        );

        if (maestroRows.length === 0) {
            return res.status(404).json({ message: "Maestro no encontrado." });
        }

        const maestro = maestroRows[0];

        // Insertar clase vinculada al maestro y su grupo
        const [result] = await connection.execute(
            'INSERT INTO clases (maestro_id, materia, grado, seccion, jornada) VALUES (?, ?, ?, ?, ?)',
            [maestro.id, materia, maestro.grado, maestro.seccion, maestro.jornada]
        );

        res.status(201).json({
            id: result.insertId,
            materia,
            grado: maestro.grado,
            seccion: maestro.seccion,
            jornada: maestro.jornada,
            message: "Clase agregada exitosamente"
        });

    } catch (error) {
        console.error("Error al agregar clase:", error);
        res.status(500).json({ message: "Error interno del servidor", error: error.message });
    } finally {
        if (connection) await connection.end();
    }
});




// Obtener maestros que pueden dar una materia (cuando tienen varias separadas por comas)
app.get('/api/maestros/materia/:materia', async (req, res) => {
    const { materia } = req.params;

    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);

        // Buscar maestros cuya lista de materias contenga la materia solicitada
        const [rows] = await connection.execute(
            "SELECT id, nombre, materias FROM maestros WHERE materias LIKE ?",
            [`%${materia}%`]
        );

        res.json(rows);

    } catch (error) {
        console.error("Error al obtener maestros por materia:", error);
        res.status(500).json({ message: "Error interno del servidor" });
    } finally {
        if (connection) await connection.end();
    }
});
// Obtener un solo traslado por ID
app.get('/api/traslados/:id', async (req, res) => {
  const { id } = req.params;
  let connection;
  try {
    connection = await mysql.createConnection(dbConfig);
    const [rows] = await connection.execute('SELECT * FROM traslados WHERE id = ?', [id]);
    if (rows.length === 0) {
      return res.status(404).json({ message: 'Traslado no encontrado' });
    }
    res.json(rows[0]);
  } catch (error) {
    console.error('Error al obtener el traslado:', error);
    res.status(500).json({ message: 'Error interno del servidor', error: error.message });
  } finally {
    if (connection) await connection.end();
  }
});


// Obtener un solo retiro por ID
app.get('/api/retiros/:id', async (req, res) => {
    const { id } = req.params;
    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);
        const [rows] = await connection.execute('SELECT * FROM retiros WHERE id = ?', [id]);
        if (rows.length === 0) {
            return res.status(404).json({ message: 'Retiro no encontrado' });
        }
        res.json(rows[0]);
    } catch (error) {
        console.error('Error al obtener el retiro:', error);
        res.status(500).json({ message: 'Error interno del servidor', error: error.message });
    } finally {
        if (connection) await connection.end();
    }
});

// Endpoint para aceptar un traslado
// Endpoint para aceptar un traslado
// Endpoint para aceptar un traslado
// Asegúrate de que 'pool' esté definido arriba: const pool = mysql.createPool(dbConfig);

async function sendWhatsAppMessage(phoneNumber, message) {
  const url = `https://wa.me/${phoneNumber}?text=${encodeURIComponent(message)}`;
  console.log('[sendWhatsAppMessage] Enlace real:', url);
  return { success: true, url };
}



app.put('/api/traslados/aceptar/:id', async (req, res) => {
  const { id } = req.params;
  const { seccion_destino, jornada_destino } = req.body;

  const normalize = (v) => (v === null || v === undefined || v === '' ? null : v);
  const seccion = normalize(seccion_destino);
  const jornada = normalize(jornada_destino);

  let connection;
  try {
    connection = await mysql.createConnection(dbConfig);

    // 1️⃣ Actualizar el traslado con la sección/jornada seleccionada
    await connection.execute(
      'UPDATE traslados SET seccion_destino = ?, jornada_destino = ?, estado = ?, fecha_resolucion = NOW() WHERE id = ?',
      [seccion, jornada, 'aceptado', id]
    );

    // 2️⃣ Volver a leer el traslado actualizado
    const [trasladoRows] = await connection.execute(
      'SELECT * FROM traslados WHERE id = ?',
      [id]
    );
    if (trasladoRows.length === 0) {
      return res.status(404).json({ message: 'Traslado no encontrado' });
    }
    const traslado = trasladoRows[0];

    // 3️⃣ Buscar maestro asignado con la nueva sección y jornada
    let maestroAsignado = null;
    const [maestroRows] = await connection.execute(
      `SELECT nombre 
       FROM maestros 
       WHERE escuela = ? AND grado = ? AND seccion = ? AND jornada = ? 
       LIMIT 1`,
      [traslado.escuela_destino, traslado.grado_destino, traslado.seccion_destino, traslado.jornada_destino]
    );
    if (maestroRows.length > 0) {
      maestroAsignado = maestroRows[0].nombre;
    }

    // 4️⃣ Actualizar matricula con los datos finales
    await connection.execute(
      `UPDATE matriculas 
       SET escuela = ?, grado = ?, seccion = ?, jornada = ?, maestro_asignado = ?, estado = ? 
       WHERE id = ?`,
      [
        traslado.escuela_destino,
        traslado.grado_destino,
        traslado.seccion_destino,
        traslado.jornada_destino,
        maestroAsignado,
        'aceptado',
        traslado.matricula_id
      ]
    );

    // 5️⃣ Obtener datos del alumno para la notificación
    const [alumnoRows] = await connection.execute(
      'SELECT nombre, identidad, telefono FROM matriculas WHERE id = ?',
      [traslado.matricula_id]
    );

    if (alumnoRows.length > 0) {
      const alumno = alumnoRows[0];
      const mensaje = `✅ Su traslado fue aceptado.
Alumno: ${alumno.nombre} (ID: ${alumno.identidad})
Escuela: ${traslado.escuela_destino}
Grado: ${traslado.grado_destino}
Sección: ${traslado.seccion_destino || 'Pendiente'}
Jornada: ${traslado.jornada_destino || 'Pendiente'}
Maestro asignado: ${maestroAsignado || 'Pendiente'}`;

      // 6️⃣ Enviar WhatsApp (simulado o real)
      await sendWhatsAppMessage(alumno.telefono, mensaje);

      return res.status(200).json({
        message: 'Traslado aceptado exitosamente',
        maestro_asignado: maestroAsignado,
        whatsappLink: `https://wa.me/${alumno.telefono}?text=${encodeURIComponent(mensaje)}`
      });
    } else {
      return res.status(404).json({ message: 'Alumno no encontrado para el traslado.' });
    }

  } catch (error) {
    console.error("Error al aceptar traslado:", error);
    res.status(500).json({
      message: "Error interno del servidor",
      error: error.message
    });
  } finally {
    if (connection) await connection.end();
  }
});


// Este código debe ir en tu server.js antes de app.listen
app.get('/api/buscar-alumno', async (req, res) => {
    const { identidad } = req.query;
    let connection;
    if (!identidad) {
        return res.status(400).json({ message: 'El número de identidad es obligatorio.' });
    }
    try {
        connection = await mysql.createConnection(dbConfig);
        const [rows] = await connection.execute(
            'SELECT id, nombre, identidad, grado, seccion, jornada, escuela, maestro_asignado, estado FROM matriculas WHERE identidad = ?',
            [identidad]
        );
        if (rows.length === 0) {
            return res.json({ message: 'Alumno no encontrado.' });
        }
        const alumno = rows[0];
        if (alumno.estado && alumno.estado.toLowerCase() === 'aceptado') {
            res.json({
                matricula_id: alumno.id,
                nombre: alumno.nombre,
                identidad: alumno.identidad,
                grado: alumno.grado,
                seccion: alumno.seccion,
                jornada: alumno.jornada,
                escuela: alumno.escuela,
                maestro: alumno.maestro_asignado
            });
        } else {
            res.json({ message: 'El alumno no está en estado "aceptado".' });
        }
    } catch (error) {
        console.error('Error al buscar alumno por identidad:', error);
        res.status(500).json({ message: 'Error interno del servidor', error: error.message });
    } finally {
        if (connection) await connection.end();
    }
});




// =======================================
// LOGIN ADMIN (CORRECTAMENTE CERRADO)
// =======================================
// =======================================
// LOGIN ADMIN (usando POOL)
// =======================================
app.post('/api/admin-login', async (req, res) => {
    const { usuario, password } = req.body;
    console.log("📥 Datos recibidos:", usuario, password);

    try {
        const [rows] = await pool.execute(
            'SELECT * FROM usuarios WHERE usuario = ? AND rol = "admin" LIMIT 1',
            [usuario]
        );

        if (rows.length === 0) {
            return res.status(401).json({ success: false, message: 'Usuario no encontrado' });
        }

        const admin = rows[0];

        // Si usas contraseñas en texto plano, comparamos directo:
        if (admin.password_hash === password) {
            return res.json({
                success: true,
                message: 'Login correcto',
                usuario: admin.usuario,
                rol: admin.rol
            });
        } else {
            return res.status(401).json({ success: false, message: 'Contraseña incorrecta' });
        }
    } catch (error) {
        console.error('Error en login admin:', error);
        res.status(500).json({ success: false, message: 'Error en el servidor' });
    }
});


// Iniciar el servidor
app.listen(port, () => {
    console.log(`Backend corriendo en http://localhost:${port}`);
});
