export interface CartLine {
  productId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  /** Optional product thumbnail for cart / receipt UI. */
  imageUrl?: string | null;
  /** Available stock when known — used to clamp cart qty and avoid oversell. */
  stockQuantity?: number | null;
  /** Chosen size/colour for products with variants. */
  variantId?: string | null;
  /** Human label for the chosen variant, e.g. "XL". */
  variantLabel?: string | null;
}

/** Unique key per cart line: the same product in two sizes is two lines. */
export function cartLineKey(line: Pick<CartLine, "productId" | "variantId">): string {
  return `${line.productId}:${line.variantId ?? ""}`;
}
