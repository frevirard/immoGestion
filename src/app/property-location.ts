import { PropertyUnit } from './models';

export function propertyLocation(property?: PropertyUnit | null): string {
  if (!property) {
    return 'Lot indisponible';
  }

  return [property.address, property.district, property.city]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(' · ') || property.category;
}
