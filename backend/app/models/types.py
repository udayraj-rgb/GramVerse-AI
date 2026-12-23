from sqlalchemy import String, TypeDecorator
import geoalchemy2


class SafeGeometry(TypeDecorator):
    """
    Transparent Geometry TypeDecorator that compiles to:
    - PostGIS geoalchemy2.Geometry('POINT', srid=4326) on PostgreSQL
    - Standard String column on SQLite (for test runs without SpatiaLite C-extension)
    """
    impl = String
    cache_ok = True

    def __init__(self, geometry_type="POINT", srid=4326, **kwargs):
        super().__init__()
        self.geometry_type = geometry_type
        self.srid = srid
        self.geo_type = geoalchemy2.Geometry(geometry_type=geometry_type, srid=srid, **kwargs)
        self.spatial_index = self.geo_type.spatial_index
        self.use_N_D_index = self.geo_type.use_N_D_index

    def load_dialect_impl(self, dialect):
        # GeoAlchemy probes for raster types without a dialect during DDL.
        if dialect is None:
            return self.impl
        if dialect.name == "postgresql":
            return dialect.type_descriptor(self.geo_type)
        return dialect.type_descriptor(String(255))
