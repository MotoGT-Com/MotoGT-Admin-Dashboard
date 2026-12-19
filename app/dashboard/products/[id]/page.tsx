"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { LoadingState } from "@/components/loading-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ArrowLeft,
  Edit,
  Trash2,
  Package,
  DollarSign,
  Calendar,
  Tag,
  Car,
  Palette,
  Layers,
  Upload,
  X,
  Star,
  Loader2,
  Save,
  XCircle,
  Plus,
  ExternalLink,
} from "lucide-react";
import { buildStorefrontProductUrl } from "@/lib/products/catalog-helpers";
import { Separator } from "@/components/ui/separator";
import {
  productService,
  Product,
  type ProductVariant,
  buildProductImageRemovalPayload,
  wasProductImageRemoved,
  buildSetPrimaryImagePayload,
  buildSetSecondaryImagePayload,
  getEffectiveStockQuantity,
} from "@/lib/services/product.service";
import {
  productCarCompatibilityService,
  ProductCarCompatibility,
} from "@/lib/services/product-car-compatibility.service";
import { carService } from "@/lib/services/car.service";
import { settingsService } from "@/lib/services/settings.service";
import { uploadService } from "@/lib/services/upload.service";
import { categoryService, Category } from "@/lib/services/category.service";
import { toast } from "sonner";
import { getEnglishLanguageId, getArabicLanguageId } from "@/lib/utils";
import { ConfirmDeleteDialog } from "@/components/confirm-delete-dialog";
import { ProductCarTrimsManager } from "@/components/product-car-trims-manager";

const COMING_SOON_STOCK_QUANTITY = 1000000;

export default function ProductDetailPage() {
  const params = useParams();
  const router = useRouter();
  const productId = params.id as string;

  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [pendingImageDelete, setPendingImageDelete] = useState<{
    url: string;
    type: "main" | "secondary" | "gallery";
  } | null>(null);
  const [deletingImage, setDeletingImage] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState<any | null>(null);
  const [uploadingImage, setUploadingImage] = useState<string | null>(null); // 'main', 'secondary', or 'gallery'
  const [isEditing, setIsEditing] = useState(false);
  const [isComingSoon, setIsComingSoon] = useState(false);
  // Per-variant stock being edited, keyed by variant SKU.
  const [variantStock, setVariantStock] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [subcategories, setSubcategories] = useState<Category[]>([]);
  const [selectedStore, setSelectedStore] = useState<any | null>(null);
  const [formData, setFormData] = useState({
    name: "",
    nameAr: "",
    itemCode: "",
    price: "",
    stockQuantity: "",
    description: "",
    descriptionAr: "",
    categoryId: "",
    subCategoryId: "",
    color: "",
    material: "",
    brand: "",
    size: "",
  });
  const [categoryName, setCategoryName] = useState<string>("");
  const [subcategoryName, setSubcategoryName] = useState<string>("");

  // Car compatibility management
  const [compatibilities, setCompatibilities] = useState<
    ProductCarCompatibility[]
  >([]);
  const [showCompatibilityDialog, setShowCompatibilityDialog] = useState(false);
  const [managerInitialCar, setManagerInitialCar] = useState<{
    carId?: string;
    brand?: string;
    model?: string;
  } | null>(null);
  const [availableCars, setAvailableCars] = useState<any[]>([]);

  const openTrimsManager = (car?: {
    carId?: string;
    brand?: string;
    model?: string;
  }) => {
    if (car) {
      setManagerInitialCar(car);
    } else if (compatibilitiesByCar.length > 0) {
      const group = compatibilitiesByCar[0];
      setManagerInitialCar({
        carId: group.carId,
        brand: group.carBrand,
        model: group.carModel,
      });
    } else {
      setManagerInitialCar(null);
    }
    setShowCompatibilityDialog(true);
  };

  /** Group compatibility rows by car for display */
  const compatibilitiesByCar = compatibilities.reduce<
    {
      carId: string;
      carBrand: string;
      carModel: string;
      rows: ProductCarCompatibility[];
    }[]
  >((groups, compat) => {
    const existing = groups.find((g) => g.carId === compat.carId);
    if (existing) {
      existing.rows.push(compat);
    } else {
      groups.push({
        carId: compat.carId,
        carBrand: compat.carBrand,
        carModel: compat.carModel,
        rows: [compat],
      });
    }
    return groups;
  }, []);

  useEffect(() => {
    const initLanguage = async () => {
      const savedLanguage = settingsService.getSelectedLanguage();
      if (savedLanguage) {
        setSelectedLanguage(savedLanguage);
      } else {
        const languages = await settingsService.getLanguages();
        if (languages.length > 0) {
          setSelectedLanguage(languages[0]);
        }
      }
    };
    initLanguage();
  }, []);

  useEffect(() => {
    const initStoreAndCategories = async () => {
      const savedStore = settingsService.getSelectedStore();
      if (savedStore) {
        setSelectedStore(savedStore);
      } else {
        const stores = await settingsService.getStores();
        if (stores.length > 0) {
          setSelectedStore(stores[0]);
        }
      }

      if (selectedLanguage) {
        try {
          const fetchedCategories = await categoryService.listCategories({
            storeId: savedStore?.id || "",
            languageId: selectedLanguage.id,
            includeSubcategories: true,
            limit: 100,
          });

          const categoriesWithNames = fetchedCategories.map((cat) => ({
            ...cat,
            name: categoryService.getCategoryName(cat, selectedLanguage.code),
          }));

          setCategories(categoriesWithNames);
        } catch (error) {
          console.error("Failed to fetch categories:", error);
        }
      }
    };
    if (selectedLanguage) {
      initStoreAndCategories();
    }
  }, [selectedLanguage]);

  useEffect(() => {
    if (selectedLanguage) {
      fetchProduct();
    }
  }, [selectedLanguage, productId, categories]); // Re-fetch when categories are loaded

  const fetchProduct = async () => {
    if (!selectedLanguage) return;

    try {
      setLoading(true);
      const response = await productService.getProductById(
        productId,
        selectedLanguage.id,
      );

      // Extract display data
      const translation = response.translations?.find(
        (t) => t.languageCode === selectedLanguage.code,
      );
      const specs = response.specs?.[selectedLanguage.code];

      setProduct({
        ...response,
        name: translation?.name || response.itemCode,
        description: translation?.description || "",
        color: specs?.color?.value || "-",
        material: specs?.material?.value || "-",
      });

      // Set category and subcategory names from API response objects
      if (response.category) {
        setCategoryName(
          response?.category?.translations?.find(
            (t) => t.languageCode === selectedLanguage.code,
          )?.name || response.category.id,
        );
      }

      if (response.subCategory) {
        setSubcategoryName(
          response?.subCategory?.translations?.find(
            (t) => t.languageCode === selectedLanguage.code,
          )?.name || response.subCategory.id,
        );
      }

      // Load car compatibilities and available cars
      await loadCompatibilities();
      await loadAvailableCars();
    } catch (error: any) {
      console.error("Failed to fetch product:", error);
      toast.error("Error", {
        description: error.message || "Failed to fetch product details",
      });
      router.push("/dashboard/products");
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    try {
      await productService.deleteProduct(productId);
      toast.error("Success", { description: "Product deleted successfully" });
      router.push("/dashboard/products");
    } catch (error: any) {
      toast.error("Error", {
        description: error.message || "Failed to delete product",
      });
    }
  };

  const handleEditMode = () => {
    if (!product || !selectedLanguage) return;

    const specs = product.specs?.[selectedLanguage.code];

    // Extract English and Arabic translations
    const englishTranslation = product.translations?.find(
      (t) => t.languageCode === "en",
    );
    const arabicTranslation = product.translations?.find(
      (t) => t.languageCode === "ar",
    );

    setFormData({
      name: englishTranslation?.name || "",
      nameAr: arabicTranslation?.name || "",
      itemCode: product.itemCode,
      price: product.price.toString(),
      stockQuantity: getEffectiveStockQuantity(product).toString(),
      description: englishTranslation?.description || "",
      descriptionAr: arabicTranslation?.description || "",
      categoryId: product.categoryId || "",
      subCategoryId: product.subCategoryId || "",
      color: specs?.color?.value || "",
      material: specs?.material?.value || "",
      brand: specs?.brand?.value || "",
      size: specs?.size?.value || "",
    });
    setIsComingSoon(
      product.stockQuantity === COMING_SOON_STOCK_QUANTITY &&
        (!product.variants || product.variants.length === 0),
    );
    setVariantStock(
      Object.fromEntries(
        (product.variants ?? [])
          .filter((v) => v.sku)
          .map((v) => [v.sku!, String(v.stockQuantity ?? 0)]),
      ),
    );

    // Set subcategories if category is selected
    if (product.categoryId) {
      const selectedCategory = categories.find(
        (cat) => cat.id === product.categoryId,
      );
      if (selectedCategory && selectedCategory.subcategories) {
        const subsWithNames = selectedCategory.subcategories.map((sub) => ({
          ...sub,
          name: categoryService.getCategoryName(
            sub,
            selectedLanguage?.code || "en",
          ),
        }));
        setSubcategories(subsWithNames);
      }
    }

    setIsEditing(true);
  };

  // Load car compatibilities
  const loadCompatibilities = async () => {
    if (!productId) return;

    try {
      const data =
        await productCarCompatibilityService.listCompatibilities(productId);
      setCompatibilities(data);
    } catch (error: any) {
      toast.error("Error", {
        description: "Failed to load car compatibilities",
      });
    }
  };

  // Load available cars
  const loadAvailableCars = async () => {
    if (!selectedStore) return [];

    try {
      const cars = await carService.listCars({
        store_id: selectedStore.id,
        limit: 1000,
      });
      setAvailableCars(cars || []);
      return cars || [];
    } catch (error) {
      console.error("Error fetching cars:", error);
      setAvailableCars([]);
      return [];
    }
  };

  const handleCancelEdit = () => {
    setIsEditing(false);
    setIsComingSoon(false);
    setVariantStock({});
    setFormData({
      name: "",
      nameAr: "",
      itemCode: "",
      price: "",
      stockQuantity: "",
      description: "",
      descriptionAr: "",
      categoryId: "",
      subCategoryId: "",
      color: "",
      material: "",
      brand: "",
      size: "",
    });
  };

  const handleSaveEdit = async () => {
    if (!product || !selectedLanguage || !selectedStore) return;

    const hasVariants = Boolean(product.variants && product.variants.length > 0);

    // Validation for English fields
    if (
      !formData.name ||
      !formData.price ||
      (!hasVariants && !formData.stockQuantity)
    ) {
      toast.error("Validation Error", {
        description:
          "Please fill in all required English fields (Name, Price" +
          (!hasVariants ? ", Stock Quantity" : "") +
          ")",
      });
      return;
    }

    // Validation for Arabic fields
    if (!formData.nameAr) {
      toast.error("Validation Error", {
        description: "Arabic name is required",
      });
      return;
    }

    // Variant stock: whole numbers ≥ 0, sent back with every variant so the
    // backend keeps the rest of each variant unchanged.
    let editedVariants: ProductVariant[] | undefined;
    if (hasVariants) {
      editedVariants = [];
      for (const v of product.variants!) {
        const raw = v.sku ? variantStock[v.sku] : undefined;
        const qty = raw === undefined ? v.stockQuantity : Number(raw);
        if (raw !== undefined && (raw.trim() === "" || !Number.isInteger(qty) || qty < 0)) {
          toast.error("Validation Error", {
            description: `Stock for ${v.sku} must be a whole number of 0 or more`,
          });
          return;
        }
        editedVariants.push({ ...v, stockQuantity: qty });
      }
    }

    try {
      setSaving(true);

      // Get language IDs
      const languages = await settingsService.getLanguages();
      const englishLangId = getEnglishLanguageId(languages);
      const arabicLangId = getArabicLanguageId(languages);

      // Send stock and price only when they were edited here: this form may have
      // been open while orders were coming in, and would put sold items back.
      const stockEdited = editedVariants
        ? editedVariants.some(
            (v, i) => v.stockQuantity !== product.variants![i].stockQuantity,
          )
        : parseInt(formData.stockQuantity) !== getEffectiveStockQuantity(product);
      const priceEdited = parseFloat(formData.price) !== Number(product.price);

      const savedSpecs = product.specs?.[selectedLanguage.code];
      // An empty value removes the specification
      const specifications = (["color", "material"] as const)
        .filter((key) => formData[key] !== (savedSpecs?.[key]?.value || ""))
        .map((key) => ({
          ...(englishLangId ? { languageId: englishLangId } : {}),
          specKey: key,
          specValue: formData[key],
          specType: "text" as const,
          isFilterable: true,
        }));

      const updatedProductData = {
        itemCode: formData.itemCode,
        categoryId: formData.categoryId,
        subCategoryId:
          formData.subCategoryId || (product.subCategoryId ? null : undefined),
        ...(priceEdited ? { price: parseFloat(formData.price) } : {}),
        ...(stockEdited && !editedVariants
          ? { stockQuantity: parseInt(formData.stockQuantity) }
          : {}),
        variants: !stockEdited ? undefined : editedVariants?.map((v) => ({
          sku: v.sku,
          size: v.size ?? null,
          color: v.color ?? null,
          priceAdjustment: v.priceAdjustment,
          stockQuantity: v.stockQuantity,
          mainImage: v.mainImage ?? null,
          images: v.images ?? [],
          isActive: v.isActive,
        })),
        brand: formData.brand || undefined,
        size: formData.size || undefined,
        translations: [
          {
            languageId: englishLangId,
            name: formData.name,
            description: formData.description || undefined,
          },
          {
            languageId: arabicLangId,
            name: formData.nameAr,
            description: formData.descriptionAr || undefined,
          },
        ],
        ...(specifications.length > 0 ? { specifications } : {}),
      };

      await productService.updateProduct(productId, updatedProductData);

      toast.success("Success", { description: "Product updated successfully" });

      setIsEditing(false);
      await fetchProduct(); // Refresh product data
    } catch (error: any) {
      console.error("Failed to update product:", error);
      toast.error("Error", {
        description: error.message || "Failed to update product",
      });
    } finally {
      setSaving(false);
    }
  };

  // Update subcategories when category changes
  useEffect(() => {
    if (formData.categoryId && formData.categoryId !== "") {
      const selectedCategory = categories.find(
        (cat) => cat.id === formData.categoryId,
      );
      if (selectedCategory && selectedCategory.subcategories) {
        const subsWithNames = selectedCategory.subcategories.map((sub) => ({
          ...sub,
          name: categoryService.getCategoryName(
            sub,
            selectedLanguage?.code || "en",
          ),
        }));
        setSubcategories(subsWithNames);
      } else {
        setSubcategories([]);
      }
    } else {
      setSubcategories([]);
      setFormData((prev) => ({ ...prev, subCategoryId: "" }));
    }
  }, [formData.categoryId, categories, selectedLanguage]);

  const handleImageUpload = async (
    file: File,
    imageField: "main_image" | "secondary_image" | "images",
  ) => {
    // Validate file
    const validation = uploadService.validateImageFile(file);
    if (!validation.valid) {
      toast.error("Invalid File", { description: validation.error });
      return;
    }

    try {
      setUploadingImage(imageField);
      const response = await uploadService.uploadImage(
        file,
        "product",
        productId,
        imageField,
      );

      toast.success("Success", { description: "Image uploaded successfully" });

      // Refresh product data
      await fetchProduct();
    } catch (error: any) {
      toast.error("Error", {
        description: error.message || "Failed to upload image",
      });
    } finally {
      setUploadingImage(null);
    }
  };

  const buildMinimalUpdatePayload = (updates: Record<string, unknown>) => {
    if (!product) return updates;

    return {
      itemCode: product.itemCode,
      storeId: product.storeId,
      categoryId: product.categoryId || "",
      subCategoryId: product.subCategoryId || undefined,
      price: product.price,
      stockQuantity: product.stockQuantity,
      ...updates,
    };
  };

  const handleDeleteImage = async (
    imageUrl: string,
    imageType: "main" | "secondary" | "gallery",
  ) => {
    if (!product) return;

    try {
      const imageUpdates = buildProductImageRemovalPayload(
        product,
        imageType,
        imageUrl,
      );
      const updatedProduct = await productService.updateProduct(
        productId,
        imageUpdates,
      );

      if (!wasProductImageRemoved(updatedProduct, imageType, imageUrl)) {
        throw new Error(
          "The server did not remove the image. Please try again.",
        );
      }

      toast.success("Success", { description: "Image removed successfully" });
      await fetchProduct();
    } catch (error: any) {
      toast.error("Error", {
        description: error.message || "Failed to remove image",
      });
      throw error;
    }
  };

  const confirmPendingImageDelete = async () => {
    if (!pendingImageDelete) return;
    setDeletingImage(true);
    try {
      await handleDeleteImage(
        pendingImageDelete.url,
        pendingImageDelete.type,
      );
      setPendingImageDelete(null);
    } catch {
      // Error toast already shown in handleDeleteImage
    } finally {
      setDeletingImage(false);
    }
  };

  const handleSetAsPrimary = async (imageUrl: string) => {
    if (!product) return;

    try {
      const imageUpdates = buildSetPrimaryImagePayload(product, imageUrl);
      const updatePayload = buildMinimalUpdatePayload(imageUpdates);
      await productService.updateProduct(productId, updatePayload);

      toast.success("Success", { description: "Image set as primary" });

      await fetchProduct();
    } catch (error: any) {
      toast.error("Error", {
        description: error.message || "Failed to set as primary",
      });
    }
  };

  const handleSetAsSecondary = async (imageUrl: string) => {
    if (!product) return;

    try {
      const imageUpdates = buildSetSecondaryImagePayload(product, imageUrl);
      const updatePayload = buildMinimalUpdatePayload(imageUpdates);
      await productService.updateProduct(productId, updatePayload);

      toast.success("Success", { description: "Image set as secondary" });

      await fetchProduct();
    } catch (error: any) {
      toast.error("Error", {
        description: error.message || "Failed to set as secondary",
      });
    }
  };

  const getStockStatus = (quantity: number) => {
    if (quantity === COMING_SOON_STOCK_QUANTITY) {
      return {
        label: "Coming Soon",
        className: "bg-blue-900/30 text-blue-300",
      };
    }
    if (quantity === 0)
      return { label: "Out of Stock", className: "bg-red-900/30 text-red-300" };
    if (quantity < 10)
      return {
        label: "Low Stock",
        className: "bg-yellow-900/30 text-yellow-300",
      };
    return { label: "In Stock", className: "bg-green-900/30 text-green-300" };
  };

  if (loading) {
    return <LoadingState variant="full" label="Loading product…" />;
  }

  if (!product) {
    return (
      <div className="p-6">
        <p>Product not found</p>
      </div>
    );
  }

  const effectiveStock = getEffectiveStockQuantity(product);
  const stockStatus = getStockStatus(effectiveStock);
  const hasVariants = Boolean(product.variants && product.variants.length > 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3 min-w-0">
          <Button
            variant="ghost"
            size="sm"
            className="shrink-0"
            onClick={() => router.push("/dashboard/products")}
          >
            <ArrowLeft className="h-4 w-4 mr-2" />
            <span className="hidden sm:inline">Back to Products</span>
            <span className="sm:hidden">Back</span>
          </Button>
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold break-words">{product.name}</h1>
            <p className="text-muted-foreground text-sm">
              Item Code: {product.itemCode}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {isEditing ? (
            <>
              <Button
                variant="outline"
                onClick={handleCancelEdit}
                disabled={saving}
              >
                <XCircle className="h-4 w-4 mr-2" />
                Cancel
              </Button>
              <Button onClick={handleSaveEdit} disabled={saving}>
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4 mr-2" />
                    Save Changes
                  </>
                )}
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" asChild>
                <a
                  href={buildStorefrontProductUrl(product)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink className="h-4 w-4 mr-2" />
                  View on MotoGT
                </a>
              </Button>
              <Button variant="outline" onClick={handleEditMode}>
                <Edit className="h-4 w-4 mr-2" />
                Edit
              </Button>
              <Button
                variant="destructive"
                onClick={() => setDeleteDialogOpen(true)}
              >
                <Trash2 className="h-4 w-4 mr-2" />
                Delete
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Images Section */}
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>Product Images</CardTitle>
            <CardDescription>
              Manage product images (main, secondary, and gallery)
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Main Image */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-sm font-medium">Main Image</p>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={uploadingImage === "main_image"}
                  onClick={() => {
                    const input = document.createElement("input");
                    input.type = "file";
                    input.accept = "image/*";
                    input.onchange = (e: any) => {
                      const file = e.target.files?.[0];
                      if (file) handleImageUpload(file, "main_image");
                    };
                    input.click();
                  }}
                >
                  {uploadingImage === "main_image" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4 mr-1" />
                  )}
                  Upload
                </Button>
              </div>
              <div className="aspect-square relative rounded-lg overflow-hidden border group">
                <img
                  src={product.mainImage || "/placeholder.svg"}
                  alt={product.name || "Product"}
                  className="w-full h-full object-cover"
                />
                {product.mainImage && (
                  <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() =>
                        setPendingImageDelete({
                          url: product.mainImage!,
                          type: "main",
                        })
                      }
                    >
                      <X className="h-4 w-4 mr-1" />
                      Remove
                    </Button>
                  </div>
                )}
              </div>
            </div>

            {/* Secondary Image */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-sm font-medium">Secondary Image</p>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={uploadingImage === "secondary_image"}
                  onClick={() => {
                    const input = document.createElement("input");
                    input.type = "file";
                    input.accept = "image/*";
                    input.onchange = (e: any) => {
                      const file = e.target.files?.[0];
                      if (file) handleImageUpload(file, "secondary_image");
                    };
                    input.click();
                  }}
                >
                  {uploadingImage === "secondary_image" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4 mr-1" />
                  )}
                  Upload
                </Button>
              </div>
              <div className="aspect-square relative rounded-lg overflow-hidden border group">
                <img
                  src={product.secondaryImage || "/placeholder.svg"}
                  alt={`${product.name} secondary`}
                  className="w-full h-full object-cover"
                />
                {product.secondaryImage && (
                  <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() =>
                        setPendingImageDelete({
                          url: product.secondaryImage!,
                          type: "secondary",
                        })
                      }
                    >
                      <X className="h-4 w-4 mr-1" />
                      Remove
                    </Button>
                  </div>
                )}
              </div>
            </div>

            {/* Gallery Images */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-sm font-medium">
                  Gallery Images ({product.images.length || 0})
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={uploadingImage === "images"}
                  onClick={() => {
                    const input = document.createElement("input");
                    input.type = "file";
                    input.accept = "image/*";
                    input.onchange = (e: any) => {
                      const file = e.target.files?.[0];
                      if (file) handleImageUpload(file, "images");
                    };
                    input.click();
                  }}
                >
                  {uploadingImage === "images" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4 mr-1" />
                  )}
                  Add Image
                </Button>
              </div>
              {product.images && product.images.length > 0 ? (
                <div className="grid grid-cols-3 gap-2">
                  {product.images.map((img, idx) => (
                    <div
                      key={idx}
                      className="aspect-square relative rounded overflow-hidden border group"
                    >
                      <img
                        src={img}
                        alt={`${product.name} ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition flex flex-col items-center justify-center gap-1">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => handleSetAsPrimary(img)}
                          className="text-xs"
                        >
                          <Star className="h-3 w-3 mr-1" />
                          Primary
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => handleSetAsSecondary(img)}
                          className="text-xs"
                        >
                          2nd
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() =>
                            setPendingImageDelete({
                              url: img,
                              type: "gallery",
                            })
                          }
                          className="text-xs"
                        >
                          <X className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center text-sm text-muted-foreground py-8 border rounded-lg">
                  No gallery images yet
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Details Section */}
        <div className="lg:col-span-2 space-y-6">
          {/* Basic Info */}
          <Card>
            <CardHeader>
              <CardTitle>Product Information</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {isEditing ? (
                /* Edit Mode */
                <div className="space-y-4">
                  {/* English Translation Section */}
                  <div className="space-y-4">
                    <div className="space-y-1">
                      <h3 className="text-sm font-semibold">
                        English Translation
                      </h3>
                      <Separator />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="name">Product Name (English) *</Label>
                        <Input
                          id="name"
                          value={formData.name}
                          onChange={(e) =>
                            setFormData({ ...formData, name: e.target.value })
                          }
                          placeholder="Enter product name"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="itemCode">Item Code</Label>
                        <Input
                          id="itemCode"
                          value={formData.itemCode}
                          disabled
                          className="bg-muted"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="price">Price (JOD) *</Label>
                        <Input
                          id="price"
                          type="number"
                          step="0.001"
                          value={formData.price}
                          onChange={(e) =>
                            setFormData({ ...formData, price: e.target.value })
                          }
                          placeholder="0.000"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="stockQuantity">Stock Quantity *</Label>
                        <Input
                          id="stockQuantity"
                          type="number"
                          value={formData.stockQuantity}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              stockQuantity: e.target.value,
                            })
                          }
                          placeholder="0"
                          disabled={
                            isComingSoon ||
                            Boolean(product.variants && product.variants.length > 0)
                          }
                        />
                        {(!product.variants || product.variants.length === 0) && (
                          <div className="flex items-center space-x-2 pt-1">
                            <Checkbox
                              id="coming-soon"
                              checked={isComingSoon}
                              onCheckedChange={(checked) => {
                                const isChecked = checked === true;
                                setIsComingSoon(isChecked);
                                setFormData((prev) => ({
                                  ...prev,
                                  stockQuantity: isChecked
                                    ? String(COMING_SOON_STOCK_QUANTITY)
                                    : "",
                                }));
                              }}
                            />
                            <Label
                              htmlFor="coming-soon"
                              className="text-sm font-normal cursor-pointer"
                            >
                              Coming Soon
                            </Label>
                          </div>
                        )}
                        {product.variants && product.variants.length > 0 && (
                          <p className="text-xs text-muted-foreground">
                            Stock managed per variant — edit it in the
                            Product Variants table below. Total:{" "}
                            {product.variants
                              .filter((v) => v.isActive !== false)
                              .reduce((sum, v) => {
                                const raw = v.sku ? variantStock[v.sku] : undefined;
                                const n = raw === undefined ? v.stockQuantity : Number(raw);
                                return sum + (Number.isFinite(n) ? n : 0);
                              }, 0)}
                          </p>
                        )}
                        {isComingSoon &&
                          (!product.variants || product.variants.length === 0) && (
                            <p className="text-xs text-muted-foreground">
                              Quantity set automatically for coming soon products
                            </p>
                          )}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="brand">Brand</Label>
                        <Input
                          id="brand"
                          value={formData.brand}
                          onChange={(e) =>
                            setFormData({ ...formData, brand: e.target.value })
                          }
                          placeholder="e.g., Akrapovic"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="size">Size</Label>
                        <Input
                          id="size"
                          value={formData.size}
                          onChange={(e) =>
                            setFormData({ ...formData, size: e.target.value })
                          }
                          placeholder="e.g., Universal"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="color">Color/Design</Label>
                        <Input
                          id="color"
                          value={formData.color}
                          onChange={(e) =>
                            setFormData({ ...formData, color: e.target.value })
                          }
                          placeholder="e.g., Carbon Fiber"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="material">Material</Label>
                        <Input
                          id="material"
                          value={formData.material}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              material: e.target.value,
                            })
                          }
                          placeholder="e.g., ABS Plastic"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="description">Description (English)</Label>
                      <Textarea
                        id="description"
                        value={formData.description}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            description: e.target.value,
                          })
                        }
                        placeholder="Enter product description"
                        rows={3}
                      />
                    </div>
                  </div>

                  {/* Arabic Translation Section */}
                  <div className="space-y-4 pt-4">
                    <div className="space-y-1">
                      <h3 className="text-sm font-semibold">
                        Arabic Translation
                      </h3>
                      <Separator />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="nameAr">Product Name (Arabic) *</Label>
                      <Input
                        id="nameAr"
                        value={formData.nameAr}
                        onChange={(e) =>
                          setFormData({ ...formData, nameAr: e.target.value })
                        }
                        placeholder="أدخل اسم المنتج"
                        dir="rtl"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="descriptionAr">
                        Description (Arabic)
                      </Label>
                      <Textarea
                        id="descriptionAr"
                        value={formData.descriptionAr}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            descriptionAr: e.target.value,
                          })
                        }
                        placeholder="أدخل وصف المنتج"
                        rows={3}
                        dir="rtl"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="category">Category *</Label>
                      <Select
                        value={formData.categoryId}
                        onValueChange={(value) =>
                          setFormData({
                            ...formData,
                            categoryId: value,
                            subCategoryId: "",
                          })
                        }
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select category" />
                        </SelectTrigger>
                        <SelectContent>
                          {categories.map((category) => (
                            <SelectItem key={category.id} value={category.id}>
                              {category.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="subCategory">Sub Category</Label>
                      <Select
                        value={formData.subCategoryId || undefined}
                        onValueChange={(value) =>
                          setFormData({
                            ...formData,
                            subCategoryId: value === "none" ? "" : value,
                          })
                        }
                        disabled={
                          !formData.categoryId || subcategories.length === 0
                        }
                      >
                        <SelectTrigger>
                          <SelectValue
                            placeholder={
                              !formData.categoryId
                                ? "Select category first"
                                : "Select subcategory (optional)"
                            }
                          />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">None</SelectItem>
                          {subcategories.map((subcategory) => (
                            <SelectItem
                              key={subcategory.id}
                              value={subcategory.id}
                            >
                              {subcategory.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>
              ) : (
                /* View Mode */
                <>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-primary/10 rounded">
                        <DollarSign className="h-5 w-5 text-primary" />
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">Price</p>
                        <p className="text-2xl font-bold">
                          {product.price.toFixed(3)} JOD
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-primary/10 rounded">
                        <Package className="h-5 w-5 text-primary" />
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">Stock</p>
                        <div className="flex items-center gap-2">
                          <p className="text-2xl font-bold">
                            {product.stockQuantity === COMING_SOON_STOCK_QUANTITY
                              ? "Coming Soon"
                              : effectiveStock}
                          </p>
                          <Badge className={stockStatus.className}>
                            {stockStatus.label}
                          </Badge>
                        </div>
                        {hasVariants && (
                          <p className="text-xs text-muted-foreground mt-1">
                            Total across {product.variants!.length} variant(s)
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 border-t">
                    <h3 className="font-semibold mb-2">Description</h3>
                    <p className="text-muted-foreground">
                      {product.description || "No description available"}
                    </p>
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          {/* Specifications */}
          <Card>
            <CardHeader>
              <CardTitle>Specifications</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-4">
                {product.brand && (
                  <div className="flex items-center gap-3">
                    <Tag className="h-5 w-5 text-muted-foreground" />
                    <div>
                      <p className="text-sm text-muted-foreground">Brand</p>
                      <p className="font-medium">{product.brand}</p>
                    </div>
                  </div>
                )}
                {/* Show size only for non-variant products */}
                {product.size && !product.variants?.length && (
                  <div className="flex items-center gap-3">
                    <Package className="h-5 w-5 text-muted-foreground" />
                    <div>
                      <p className="text-sm text-muted-foreground">Size</p>
                      <p className="font-medium">{product.size}</p>
                    </div>
                  </div>
                )}
                {/* Show available sizes for variant products */}
                {product.variants && product.variants.length > 0 && (
                  <div className="flex items-center gap-3">
                    <Package className="h-5 w-5 text-muted-foreground" />
                    <div>
                      <p className="text-sm text-muted-foreground">
                        Available Sizes
                      </p>
                      <p className="font-medium">
                        {[
                          ...new Set(
                            product.variants.map((v) => v.size).filter(Boolean),
                          ),
                        ].join(", ") || "-"}
                      </p>
                    </div>
                  </div>
                )}
                {/* Material is always from specifications (product-level) */}
                {product.material && (
                  <div className="flex items-center gap-3">
                    <Layers className="h-5 w-5 text-muted-foreground" />
                    <div>
                      <p className="text-sm text-muted-foreground">Material</p>
                      <p className="font-medium">{product.material}</p>
                    </div>
                  </div>
                )}
                {/* Show color for non-variant products */}
                {product.color && !product.variants?.length && (
                  <div className="flex items-center gap-3">
                    <Palette className="h-5 w-5 text-muted-foreground" />
                    <div>
                      <p className="text-sm text-muted-foreground">Color</p>
                      <p className="font-medium">{product.color}</p>
                    </div>
                  </div>
                )}
                {/* Show available colors for variant products */}
                {product.variants && product.variants.length > 0 && (
                  <div className="flex items-center gap-3">
                    <Palette className="h-5 w-5 text-muted-foreground" />
                    <div>
                      <p className="text-sm text-muted-foreground">
                        Available Colors
                      </p>
                      <p className="font-medium">
                        {[
                          ...new Set(
                            product.variants
                              .map((v) => v.color)
                              .filter(Boolean),
                          ),
                        ].join(", ") || "-"}
                      </p>
                    </div>
                  </div>
                )}
                <div className="flex items-center gap-3">
                  <Tag className="h-5 w-5 text-muted-foreground" />
                  <div>
                    <p className="text-sm text-muted-foreground">Category</p>
                    <p className="font-medium">
                      {categoryName || product.categoryId}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Tag className="h-5 w-5 text-muted-foreground" />
                  <div>
                    <p className="text-sm text-muted-foreground">
                      Sub Category
                    </p>
                    <p className="font-medium">
                      {subcategoryName || product.subCategoryId || "N/A"}
                    </p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Car Compatibility */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>Car Compatibility</CardTitle>
                  <CardDescription>
                    One vehicle per product, with trims and year ranges
                  </CardDescription>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={async () => {
                    if (availableCars.length === 0) {
                      await loadAvailableCars();
                    }
                    openTrimsManager();
                  }}
                >
                  <Plus size={16} className="mr-2" />
                  Manage Trims
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {compatibilitiesByCar.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-8">
                  No vehicle linked yet. Click &quot;Manage Trims&quot; to assign
                  one make and model, then add trims.
                </p>
              ) : (
                <div className="space-y-4">
                  {compatibilitiesByCar.map((group) => (
                    <div
                      key={group.carId}
                      className="rounded-lg border bg-accent/30 p-3 space-y-2"
                    >
                      <div className="flex items-center gap-3">
                        <Car className="h-5 w-5 text-primary flex-shrink-0" />
                        <div className="flex-1">
                          <p className="font-medium">
                            {group.carBrand} {group.carModel}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {group.rows.length} trim
                            {group.rows.length === 1 ? "" : "s"}
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={async () => {
                            if (availableCars.length === 0) {
                              await loadAvailableCars();
                            }
                            openTrimsManager({
                              carId: group.carId,
                              brand: group.carBrand,
                              model: group.carModel,
                            });
                          }}
                        >
                          <Edit size={16} />
                        </Button>
                      </div>
                      <ul className="ml-8 space-y-1">
                        {group.rows.map((compat) => (
                          <li
                            key={compat.id}
                            className="text-sm text-muted-foreground flex flex-wrap gap-x-2"
                          >
                            <span>
                              {compat.trim || "All trims"}
                            </span>
                            <span>·</span>
                            <span>
                              {productCarCompatibilityService.formatYearRange(
                                compat.yearFrom,
                                compat.yearTo,
                              )}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Variants */}
          {product.variants && product.variants.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Product Variants</CardTitle>
                <CardDescription>
                  This product has {product.variants.length} variant(s)
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="border rounded-lg overflow-hidden">
                  <table className="w-full text-sm">
                    <thead className="bg-muted">
                      <tr>
                        <th className="text-left p-3 font-medium">SKU</th>
                        <th className="text-left p-3 font-medium">Size</th>
                        <th className="text-left p-3 font-medium">Color</th>
                        <th className="text-left p-3 font-medium">
                          Price Adjustment
                        </th>
                        <th className="text-left p-3 font-medium">Stock</th>
                        <th className="text-left p-3 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {product.variants.map((variant, idx) => (
                        <tr key={idx} className="border-t">
                          <td className="p-3 font-mono text-xs">
                            {variant.sku}
                          </td>
                          <td className="p-3">{variant.size || "-"}</td>
                          <td className="p-3">{variant.color || "-"}</td>
                          <td className="p-3">
                            {variant.priceAdjustment >= 0 ? "+" : ""}
                            {variant.priceAdjustment.toFixed(3)} JOD
                          </td>
                          <td className="p-3">
                            {isEditing && variant.sku ? (
                              <Input
                                type="number"
                                min={0}
                                step={1}
                                inputMode="numeric"
                                aria-label={`Stock for ${variant.sku}`}
                                className="h-8 w-24"
                                value={variantStock[variant.sku] ?? ""}
                                onChange={(e) =>
                                  setVariantStock((prev) => ({
                                    ...prev,
                                    [variant.sku!]: e.target.value,
                                  }))
                                }
                              />
                            ) : (
                              variant.stockQuantity
                            )}
                          </td>
                          <td className="p-3">
                            <Badge
                              variant={
                                variant.isActive ? "default" : "secondary"
                              }
                            >
                              {variant.isActive ? "Active" : "Inactive"}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Metadata */}
          <Card>
            <CardHeader>
              <CardTitle>Metadata</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-4">
                <div className="flex items-center gap-3">
                  <Calendar className="h-5 w-5 text-muted-foreground" />
                  <div>
                    <p className="text-sm text-muted-foreground">Created</p>
                    <p className="font-medium">
                      {new Date(product.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Calendar className="h-5 w-5 text-muted-foreground" />
                  <div>
                    <p className="text-sm text-muted-foreground">
                      Last Updated
                    </p>
                    <p className="font-medium">
                      {new Date(product.updatedAt).toLocaleDateString()}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="h-5 w-5 text-muted-foreground">🏪</div>
                  <div>
                    <p className="text-sm text-muted-foreground">Store ID</p>
                    <p className="font-medium">{product.storeId}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="h-5 w-5 text-muted-foreground">⭐</div>
                  <div>
                    <p className="text-sm text-muted-foreground">Status</p>
                    <Badge variant={product.isActive ? "default" : "secondary"}>
                      {product.isActive ? "Active" : "Inactive"}
                    </Badge>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <ProductCarTrimsManager
        open={showCompatibilityDialog}
        onOpenChange={(open) => {
          setShowCompatibilityDialog(open);
          if (!open) setManagerInitialCar(null);
        }}
        productId={productId}
        availableCars={availableCars}
        initialCarId={managerInitialCar?.carId}
        initialBrand={managerInitialCar?.brand}
        initialModel={managerInitialCar?.model}
        onSaved={async () => {
          await loadCompatibilities();
          await fetchProduct();
        }}
      />

      {/* Delete Product Dialog */}
      <ConfirmDeleteDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        title="Delete product?"
        description={`This will permanently delete the product "${product.name}". This action cannot be undone.`}
        onConfirm={async () => {
          await handleDelete();
          setDeleteDialogOpen(false);
        }}
      />

      <ConfirmDeleteDialog
        open={!!pendingImageDelete}
        onOpenChange={(open) => {
          if (!open) setPendingImageDelete(null);
        }}
        title="Remove image?"
        description={
          pendingImageDelete?.type === "main"
            ? "Remove the primary product image? This will be saved immediately."
            : pendingImageDelete?.type === "secondary"
              ? "Remove the secondary product image? This will be saved immediately."
              : "Remove this gallery image? This will be saved immediately."
        }
        confirmLabel="Remove"
        confirming={deletingImage}
        onConfirm={confirmPendingImageDelete}
      />
    </div>
  );
}
