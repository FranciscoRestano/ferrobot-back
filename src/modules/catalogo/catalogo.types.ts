export type VariantKind = "measure" | "option";
export type StockState = "ok" | "low" | "out";

export interface CategoryDto {
  id: number;
  name: string;
  description: string | null;
  active: boolean;
}

export interface BrandDto {
  id: number;
  name: string;
  active: boolean;
}

export interface VariantDto {
  id: number;
  productId: number;
  sku: string;
  label: string;
  order: number;
  price: number;
  stock: number;
  minStock: number;
  stockState: StockState;
  location: string;
  tagsExtra: string;
  active: boolean;
  cost?: number;
}

export interface ProductDto {
  id: number;
  code: string;
  name: string;
  brand: string;
  brandId: number;
  categoryId: number;
  category: string;
  providerId: number;
  provider?: string;
  kind: VariantKind;
  description: string;
  aiDescription: string | null;
  tags: string;
  image?: string;
  active: boolean;
  variants: VariantDto[];
}

export interface CatalogResponseDto {
  categories: CategoryDto[];
  brands: BrandDto[];
  products: ProductDto[];
}
