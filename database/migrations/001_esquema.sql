CREATE TABLE roles (
    id          smallint PRIMARY KEY,
    nombre      text NOT NULL UNIQUE CHECK (nombre IN ('ADMINISTRADOR', 'OPERADOR'))
);

INSERT INTO roles (id, nombre) VALUES (1, 'ADMINISTRADOR'), (2, 'OPERADOR');

CREATE TABLE usuarios (
    id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre      text NOT NULL CHECK (char_length(btrim(nombre)) BETWEEN 3 AND 80),
    usuario     text NOT NULL UNIQUE CHECK (usuario ~ '^[a-z0-9._-]{3,30}$'),
    clave_hash  text NOT NULL,
    rol_id      smallint NOT NULL REFERENCES roles (id),
    activo      boolean NOT NULL DEFAULT false,
    creado_en   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sesiones (
    token_hash  text PRIMARY KEY,
    usuario_id  integer NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
    creada_en   timestamptz NOT NULL DEFAULT now(),
    expira_en   timestamptz NOT NULL
);

CREATE INDEX sesiones_usuario_ix ON sesiones (usuario_id);

CREATE TABLE categorias (
    id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre      text NOT NULL UNIQUE CHECK (char_length(btrim(nombre)) BETWEEN 3 AND 40)
);

CREATE TABLE productos (
    id              integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    codigo          text NOT NULL CHECK (codigo ~ '^[A-Z0-9-]{3,20}$'),
    nombre          text NOT NULL CHECK (char_length(btrim(nombre)) BETWEEN 3 AND 100),
    categoria_id    integer NOT NULL REFERENCES categorias (id),
    medida          text NOT NULL CHECK (char_length(btrim(medida)) BETWEEN 1 AND 40),
    material        text NOT NULL CHECK (char_length(btrim(material)) BETWEEN 2 AND 40),
    unidad_medida   text NOT NULL CHECK (unidad_medida IN ('UNIDAD', 'CAJA', 'PAQUETE')),
    precio_compra   numeric(12, 2) NOT NULL CHECK (precio_compra >= 0),
    precio_venta    numeric(12, 2) NOT NULL CHECK (precio_venta >= 0),
    stock_minimo    integer NOT NULL DEFAULT 0 CHECK (stock_minimo >= 0),
    existencia      integer NOT NULL DEFAULT 0 CHECK (existencia >= 0),
    activo          boolean NOT NULL DEFAULT true,
    creado_en       timestamptz NOT NULL DEFAULT now(),
    actualizado_en  timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT productos_codigo_uk UNIQUE (codigo)
);

CREATE INDEX productos_categoria_ix ON productos (categoria_id);

CREATE TABLE auditorias (
    id              integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    creada_por      integer NOT NULL REFERENCES usuarios (id),
    creada_en       timestamptz NOT NULL DEFAULT now(),
    observaciones   text NOT NULL CHECK (char_length(btrim(observaciones)) BETWEEN 5 AND 300)
);

CREATE TABLE auditoria_detalles (
    id                  integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    auditoria_id        integer NOT NULL REFERENCES auditorias (id),
    producto_id         integer NOT NULL REFERENCES productos (id),
    existencia_sistema  integer NOT NULL CHECK (existencia_sistema >= 0),
    cantidad_contada    integer NOT NULL CHECK (cantidad_contada >= 0),
    diferencia          integer GENERATED ALWAYS AS (cantidad_contada - existencia_sistema) STORED,
    nota                text,
    estado              text NOT NULL CHECK (estado IN ('SIN_DIFERENCIA', 'PENDIENTE', 'AJUSTADA', 'RECHAZADA')),
    resuelta_por        integer REFERENCES usuarios (id),
    resuelta_en         timestamptz,
    motivo_resolucion   text,
    CONSTRAINT detalle_producto_uk UNIQUE (auditoria_id, producto_id),
    CONSTRAINT detalle_estado_ck CHECK (
        (cantidad_contada = existencia_sistema) = (estado = 'SIN_DIFERENCIA')
    ),
    CONSTRAINT detalle_nota_ck CHECK (
        cantidad_contada = existencia_sistema OR char_length(btrim(coalesce(nota, ''))) >= 5
    ),
    CONSTRAINT detalle_resolucion_ck CHECK (
        CASE WHEN estado IN ('AJUSTADA', 'RECHAZADA')
             THEN resuelta_por IS NOT NULL AND resuelta_en IS NOT NULL AND motivo_resolucion IS NOT NULL
             ELSE resuelta_por IS NULL AND resuelta_en IS NULL AND motivo_resolucion IS NULL
        END
    )
);

CREATE UNIQUE INDEX detalle_pendiente_uk ON auditoria_detalles (producto_id) WHERE estado = 'PENDIENTE';

CREATE TABLE movimientos (
    id                      bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    producto_id             integer NOT NULL REFERENCES productos (id),
    tipo                    text NOT NULL CHECK (tipo IN ('ENTRADA', 'SALIDA', 'AJUSTE')),
    cantidad                integer NOT NULL CHECK (cantidad > 0),
    existencia_anterior     integer NOT NULL CHECK (existencia_anterior >= 0),
    existencia_resultante   integer NOT NULL CHECK (existencia_resultante >= 0),
    fecha                   timestamptz NOT NULL DEFAULT now(),
    usuario_id              integer NOT NULL REFERENCES usuarios (id),
    justificacion           text NOT NULL CHECK (char_length(btrim(justificacion)) BETWEEN 5 AND 300),
    auditoria_detalle_id    integer UNIQUE REFERENCES auditoria_detalles (id),
    CONSTRAINT movimientos_saldo_ck CHECK (
        (tipo = 'ENTRADA' AND existencia_resultante = existencia_anterior + cantidad) OR
        (tipo = 'SALIDA' AND existencia_resultante = existencia_anterior - cantidad) OR
        (tipo = 'AJUSTE' AND abs(existencia_resultante - existencia_anterior) = cantidad)
    ),
    CONSTRAINT movimientos_ajuste_ck CHECK ((tipo = 'AJUSTE') = (auditoria_detalle_id IS NOT NULL))
);

CREATE INDEX movimientos_producto_ix ON movimientos (producto_id, fecha DESC);
CREATE INDEX movimientos_fecha_ix ON movimientos (fecha DESC);

CREATE TABLE bitacora (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    fecha       timestamptz NOT NULL DEFAULT now(),
    usuario_id  integer REFERENCES usuarios (id),
    accion      text NOT NULL,
    detalle     text NOT NULL DEFAULT '',
    ip          text
);

CREATE INDEX bitacora_fecha_ix ON bitacora (fecha DESC);

CREATE FUNCTION bloquear_cambios_historial() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'El historial de % no se puede modificar ni eliminar', TG_TABLE_NAME
        USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE TRIGGER movimientos_inmutables
    BEFORE UPDATE OR DELETE ON movimientos
    FOR EACH ROW EXECUTE FUNCTION bloquear_cambios_historial();

CREATE TRIGGER movimientos_sin_truncate
    BEFORE TRUNCATE ON movimientos
    FOR EACH STATEMENT EXECUTE FUNCTION bloquear_cambios_historial();

CREATE TRIGGER bitacora_inmutable
    BEFORE UPDATE OR DELETE ON bitacora
    FOR EACH ROW EXECUTE FUNCTION bloquear_cambios_historial();

CREATE TRIGGER detalles_sin_borrado
    BEFORE DELETE ON auditoria_detalles
    FOR EACH ROW EXECUTE FUNCTION bloquear_cambios_historial();

CREATE FUNCTION proteger_conteo() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.estado <> 'PENDIENTE'
       OR NEW.auditoria_id <> OLD.auditoria_id
       OR NEW.producto_id <> OLD.producto_id
       OR NEW.existencia_sistema <> OLD.existencia_sistema
       OR NEW.cantidad_contada <> OLD.cantidad_contada
       OR NEW.nota IS DISTINCT FROM OLD.nota THEN
        RAISE EXCEPTION 'Un conteo registrado solo admite la resolución de una diferencia pendiente'
            USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER detalles_conteo_protegido
    BEFORE UPDATE ON auditoria_detalles
    FOR EACH ROW EXECUTE FUNCTION proteger_conteo();
