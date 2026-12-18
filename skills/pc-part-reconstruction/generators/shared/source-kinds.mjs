// Photo provenance is independent of the plane or geometry measured from it.
export const isPartPhoto = source => ['manufacturer_photo', 'editorial_photo', 'field_photo'].includes(source?.kind);
