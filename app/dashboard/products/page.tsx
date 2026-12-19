"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ConfirmDeleteDialog } from "@/components/confirm-delete-dialog";
import {
  Plus,
  Search,
  Filter,
  Upload,
  X,
  MoreHorizontal,
  Star,
  Download,
  Store as StoreIcon,
  Loader2,
  Edit,
  Trash2,
  Calendar,
  ExternalLink,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  FileDown,
  ChevronDown,
} from "lucide-react";
import { LoadingState } from "@/components/loading-state";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import { productService, Product, sumVariantStock, getEffectiveStockQuantity } from "@/lib/services/product.service";
import {
  buildImportPreview,
  buildStorefrontProductUrl,
  CATALOG_STATUS_CLASS,
  CATALOG_STATUS_LABELS,
  cycleSort,
  downloadCsv,
  getCatalogStatus,
  matchesCompletenessFilter,
  sortProducts,
  type CatalogStatus,
  type CompletenessKey,
  type ImportPreviewRow,
  type ProductSortKey,
} from "@/lib/products/catalog-helpers";
import { MultiSelectFilter } from "@/components/products/multi-select-filter";
import {
  CompletenessDots,
  CompletenessQuickFilters,
} from "@/components/products/completeness-dots";
import {
  productCarCompatibilityService,
  ProductCarCompatibility,
} from "@/lib/services/product-car-compatibility.service";
import { ProductCarTrimsManager } from "@/components/product-car-trims-manager";
import { settingsService } from "@/lib/services/settings.service";
import { carService } from "@/lib/services/car.service";
import { uploadService } from "@/lib/services/upload.service";
import { categoryService, Category } from "@/lib/services/category.service";
import {
  productTypeService,
  ProductType,
} from "@/lib/services/product-type.service";
import { useAuth } from "@/lib/context/auth-context";
import { productTypeRequiresFitment } from "@/lib/domain/product-types";
import { toast } from "sonner";
import { getEnglishLanguageId, getArabicLanguageId } from "@/lib/utils";

// Local interface to avoid import issues
interface CarData {
  id: string;
  brand: string;
  model: string;
  trim?: string | null;
  yearFrom?: number | null;
  yearTo?: number | null;
  year_from?: number | null;
  year_to?: number | null;
}

interface ProductImage {
  id: string;
  url: string;
  isPrimary: boolean;
  isSecondary: boolean;
}

const COMING_SOON_STOCK_QUANTITY = 1000000;

// Helper functions to extract display data
const getProductName = (
  product: Product,
  languageCode: string = "en",
): string => {
  const translation = product.translations?.find(
    (t) => t.languageCode === languageCode,
  );
  return translation?.name || product.itemCode;
};

const getProductDescription = (
  product: Product,
  languageCode: string = "en",
): string => {
  const translation = product.translations?.find(
    (t) => t.languageCode === languageCode,
  );
  return translation?.description || "";
};

const getProductColor = (
  product: Product,
  languageCode: string = "en",
): string => {
  return product.specs?.[languageCode]?.color?.value || "-";
};

const getProductMaterial = (
  product: Product,
  languageCode: string = "en",
): string => {
  return product.specs?.[languageCode]?.material?.value || "-";
};

const getCarInfo = (product: Product): string => {
  if (!product.carCompatibility || product.carCompatibility.length === 0)
    return "-";
  const car = product.carCompatibility[0];
  return `${car.carBrand} ${car.carModel} (${car.carYearFrom}-${car.carYearTo})`;
};

export default function ProductsPage() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();

  // Store and Language state
  const [stores, setStores] = useState<any[]>([]);
  const [languages, setLanguages] = useState<any[]>([]);
  const [selectedStore, setSelectedStore] = useState<any | null>(null);
  const [selectedLanguage, setSelectedLanguage] = useState<any | null>(null);
  const [storesLoading, setStoresLoading] = useState(true);

  // Products state
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(20);
  const [totalProducts, setTotalProducts] = useState(0);

  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState("");
  const [filterCarBrands, setFilterCarBrands] = useState<string[]>([]);
  const [filterCarModels, setFilterCarModels] = useState<string[]>([]);
  const [filterCarTrim, setFilterCarTrim] = useState("any");
  const [filterCarYear, setFilterCarYear] = useState("any");
  const [filterMake, setFilterMake] = useState("any");
  const [filterModel, setFilterModel] = useState("any");
  const [filterYear, setFilterYear] = useState("any");
  const [filterProductType, setFilterProductType] = useState("any");
  const [filterCategories, setFilterCategories] = useState<string[]>([]);
  const [filterSubCategories, setFilterSubCategories] = useState<string[]>([]);
  const [filterStatuses, setFilterStatuses] = useState<CatalogStatus[]>([]);
  const [completenessFilters, setCompletenessFilters] = useState<
    CompletenessKey[]
  >([]);
  const [dateAddedFrom, setDateAddedFrom] = useState("");
  const [dateAddedTo, setDateAddedTo] = useState("");
  const [dateUpdatedFrom, setDateUpdatedFrom] = useState("");
  const [dateUpdatedTo, setDateUpdatedTo] = useState("");
  const [sortKey, setSortKey] = useState<ProductSortKey>(null);
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isBulkDialogOpen, setIsBulkDialogOpen] = useState(false);
  const [bulkPrice, setBulkPrice] = useState("");
  const [bulkStock, setBulkStock] = useState("");
  const [bulkSaving, setBulkSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [importPreview, setImportPreview] = useState<ImportPreviewRow[] | null>(
    null,
  );
  const [importCommitting, setImportCommitting] = useState(false);
  /** Full filtered set for export / client pagination when advanced filters are on */
  const [filteredAllProducts, setFilteredAllProducts] = useState<Product[]>([]);

  // Product types
  const [productTypes, setProductTypes] = useState<ProductType[]>([]);

  // Car brands, models, and trims
  const [carBrands, setCarBrands] = useState<string[]>([]);
  const [carModels, setCarModels] = useState<string[]>([]);
  const [carTrims, setCarTrims] = useState<string[]>([]);
  const [loadingFilterTrims, setLoadingFilterTrims] = useState(false);
  /** Compatibilities keyed by product id for the active brand+model (for trim filter) */
  const [brandModelCompatMap, setBrandModelCompatMap] = useState<
    Record<string, ProductCarCompatibility[]>
  >({});

  // Categories and subcategories
  const [categories, setCategories] = useState<Category[]>([]);
  const [subcategories, setSubcategories] = useState<Category[]>([]);
  const [modalCategories, setModalCategories] = useState<Category[]>([]); // Categories for the Add/Edit modal

  // Available cars and selected car IDs for product compatibility
  const [availableCars, setAvailableCars] = useState<CarData[]>([]);
  const [selectedCarCompatibility, setSelectedCarCompatibility] = useState<
    Array<{ carId: string; yearFrom?: number; yearTo?: number | null }>
  >([]);
  const [carPickerOpen, setCarPickerOpen] = useState(false);
  const [carSearch, setCarSearch] = useState("");

  // Car compatibility management (edit existing product)
  const [compatibilities, setCompatibilities] = useState<
    ProductCarCompatibility[]
  >([]);
  const [showCompatibilityDialog, setShowCompatibilityDialog] = useState(false);
  const [managerInitialCar, setManagerInitialCar] = useState<{
    carId?: string;
    brand?: string;
    model?: string;
  } | null>(null);

  const openTrimsManager = (car?: {
    carId?: string;
    brand?: string;
    model?: string;
  }) => {
    if (car) {
      setManagerInitialCar(car);
    } else if (compatibilities.length > 0) {
      const first = compatibilities[0];
      setManagerInitialCar({
        carId: first.carId,
        brand: first.carBrand,
        model: first.carModel,
      });
    } else {
      setManagerInitialCar(null);
    }
    setShowCompatibilityDialog(true);
  };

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

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [deleteProduct, setDeleteProduct] = useState<Product | null>(null);
  const [pendingVariantDeleteId, setPendingVariantDeleteId] = useState<
    string | null
  >(null);
  const [pendingImageRemoveId, setPendingImageRemoveId] = useState<
    string | null
  >(null);
  const [isImportDialogOpen, setIsImportDialogOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importResults, setImportResults] = useState<{
    success: number;
    failed: number;
    errors: string[];
  } | null>(null);
  const [uploadedImages, setUploadedImages] = useState<ProductImage[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const importFileInputRef = useRef<HTMLInputElement>(null);

  const [isComingSoon, setIsComingSoon] = useState(false);

  // Variants state
  const [hasVariants, setHasVariants] = useState(false);
  const [variants, setVariants] = useState<
    Array<{
      id: string;
      sku?: string;
      size?: string;
      color?: string;
      priceAdjustment: number;
      stockQuantity: number;
      mainImage?: string;
      images?: string[];
      isActive: boolean;
    }>
  >([]);
  const [isVariantDialogOpen, setIsVariantDialogOpen] = useState(false);
  const [editingVariant, setEditingVariant] = useState<any | null>(null);
  const [variantFormData, setVariantFormData] = useState({
    size: "",
    color: "",
    priceAdjustment: "0",
    stockQuantity: "0",
    isActive: true,
  });

  // Fetch stores and languages on mount
  useEffect(() => {
    if (authLoading || !isAuthenticated) return;

    const initializeStoresAndLanguages = async () => {
      try {
        setStoresLoading(true);

        const fetchedStores = await settingsService.getStores();
        const fetchedLanguages = await settingsService.getLanguages();

        setStores(fetchedStores);
        setLanguages(fetchedLanguages);

        // Set selected store from localStorage or first store
        const savedStore = settingsService.getSelectedStore();
        if (savedStore && fetchedStores.some((s) => s.id === savedStore.id)) {
          setSelectedStore(savedStore);
        } else if (fetchedStores.length > 0) {
          setSelectedStore(fetchedStores[0]);
          settingsService.setSelectedStore(fetchedStores[0].id);
        }

        // Set selected language from localStorage or first language
        const savedLanguage = settingsService.getSelectedLanguage();
        if (
          savedLanguage &&
          fetchedLanguages.some((l) => l.id === savedLanguage.id)
        ) {
          setSelectedLanguage(savedLanguage);
        } else if (fetchedLanguages.length > 0) {
          setSelectedLanguage(fetchedLanguages[0]);
          settingsService.setSelectedLanguage(fetchedLanguages[0].id);
        }

        // Fetch car brands for filters
        if (fetchedStores.length > 0 && fetchedLanguages.length > 0) {
          try {
            const cars = await carService.listCars({
              store_id: fetchedStores[0].id,
              limit: 1000,
            });
            const brands = [...new Set(cars.map((car) => car.brand))].sort();
            setCarBrands(brands);
          } catch (error) {
            console.error("Failed to fetch cars for filters:", error);
          }

          try {
            // Fetch product types
            const fetchedProductTypes = await productTypeService.getAll(
              fetchedLanguages[0].id,
            );
            setProductTypes(fetchedProductTypes);
          } catch (error) {
            console.error("Failed to fetch product types:", error);
            toast.error("Error", {
              description: "Failed to load product types",
            });
          }
        }
      } catch (error: any) {
        console.error("Failed to fetch stores/languages:", error);
        toast.error("Error", {
          description: "Failed to load stores and languages",
        });
      } finally {
        setStoresLoading(false);
      }
    };

    initializeStoresAndLanguages();
  }, [authLoading, isAuthenticated]);

  // Handle edit query parameter
  useEffect(() => {
    const editProductId = searchParams.get("edit");
    if (editProductId && selectedStore && selectedLanguage) {
      // Fetch the product to edit
      const fetchProductToEdit = async () => {
        try {
          const productToEdit = await productService.getProductById(
            editProductId,
            selectedLanguage.id,
          );
          handleOpenDialog(productToEdit);
          // Clear the edit query parameter
          const params = new URLSearchParams(searchParams.toString());
          params.delete("edit");
          const qs = params.toString();
          router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
        } catch (error: any) {
          console.error("Failed to fetch product for editing:", error);
          toast.error("Error", {
            description: "Failed to load product for editing",
          });
        }
      };
      fetchProductToEdit();
    }
  }, [searchParams, selectedStore, selectedLanguage]);

  // Load filter categories for the active product type filter
  useEffect(() => {
    const loadFilterCategories = async () => {
      if (!selectedStore || !selectedLanguage) return;

      try {
        const typeId =
          filterProductType !== "any" ? filterProductType : undefined;
        const fetchedCategories = await categoryService.listCategories({
          storeId: selectedStore.id,
          languageId: selectedLanguage.id,
          productTypeId: typeId,
          isActive: true,
          includeSubcategories: true,
          limit: 100,
        });

        const categoriesWithNames = fetchedCategories.map((cat) => ({
          ...cat,
          name: categoryService.getCategoryName(cat, selectedLanguage.code),
          subcategories: cat.subcategories?.map((sub) => ({
            ...sub,
            name: categoryService.getCategoryName(sub, selectedLanguage.code),
          })),
        }));

        setCategories(categoriesWithNames);
      } catch (error) {
        console.error("Failed to fetch categories:", error);
        toast.error("Error", {
          description: "Failed to load categories",
        });
      }
    };

    loadFilterCategories();
  }, [selectedStore, selectedLanguage, filterProductType]);

  // Helper function to get car ID from brand/model
  const getCarIdFromBrandModel = (
    brand: string,
    model: string,
  ): string | undefined => {
    const car = availableCars.find(
      (c) => c.brand === brand && c.model === model,
    );
    return car?.id;
  };

  const mapDisplay = (list: Product[]) =>
    (Array.isArray(list) ? list : []).map((product: Product) => ({
      ...product,
      name: getProductName(product, selectedLanguage!.code),
      description: getProductDescription(product, selectedLanguage!.code),
      color: getProductColor(product, selectedLanguage!.code),
      material: getProductMaterial(product, selectedLanguage!.code),
      carInfo: getCarInfo(product),
    }));

  const applyClientFilters = (
    list: Product[],
    compatMap: Record<string, ProductCarCompatibility[]> = brandModelCompatMap
  ) => {
    let next = list;

    // Multi brand/model only — single values already sent to the API
    if (filterCarBrands.length > 1) {
      const brands = new Set(filterCarBrands.map((b) => b.toLowerCase()));
      next = next.filter(
        (p) =>
          (p.carCompatibility || []).some((c) =>
            brands.has((c.carBrand || "").toLowerCase())
          ) || (p.brand && brands.has(p.brand.toLowerCase()))
      );
    }

    if (filterCarModels.length > 1) {
      const models = new Set(filterCarModels.map((m) => m.toLowerCase()));
      next = next.filter((p) =>
        (p.carCompatibility || []).some((c) =>
          models.has((c.carModel || "").toLowerCase())
        )
      );
    }

    if (
      filterCarTrim !== "any" &&
      filterCarBrands.length === 1 &&
      filterCarModels.length === 1
    ) {
      const brandL = filterCarBrands[0].toLowerCase();
      const modelL = filterCarModels[0].toLowerCase();
      const trimL = filterCarTrim.toLowerCase();
      next = next.filter((product) => {
        const comps =
          compatMap[product.id] || product.carCompatibility || [];
        return comps.some((c) => {
          const sameVehicle =
            (c.carBrand || "").toLowerCase() === brandL &&
            (c.carModel || "").toLowerCase() === modelL;
          if (!sameVehicle) return false;
          return (c.trim || "").trim().toLowerCase() === trimL;
        });
      });
    }

    if (filterStatuses.length > 0) {
      const set = new Set(filterStatuses);
      next = next.filter((p) => set.has(getCatalogStatus(p)));
    }

    if (completenessFilters.length > 0) {
      next = next.filter((p) =>
        matchesCompletenessFilter(p, completenessFilters)
      );
    }

    const inRange = (iso: string, from: string, to: string) => {
      const t = new Date(iso).getTime();
      if (from && t < new Date(from).setHours(0, 0, 0, 0)) return false;
      if (to && t > new Date(to).setHours(23, 59, 59, 999)) return false;
      return true;
    };

    if (dateAddedFrom || dateAddedTo) {
      next = next.filter((p) => inRange(p.createdAt, dateAddedFrom, dateAddedTo));
    }
    if (dateUpdatedFrom || dateUpdatedTo) {
      next = next.filter((p) =>
        inRange(p.updatedAt, dateUpdatedFrom, dateUpdatedTo)
      );
    }

    return sortProducts(next, sortKey, sortOrder);
  };

  const fetchAllProductPages = async (
    baseParams: Parameters<typeof productService.listProducts>[0]
  ) => {
    const all: Product[] = [];
    let page = 1;
    let totalPages = 1;
    const maxPages = 25;
    while (page <= totalPages && page <= maxPages) {
      const response = await productService.listProducts({
        ...baseParams,
        page,
        limit: 100,
      });
      all.push(...(Array.isArray(response.data) ? response.data : []));
      totalPages = response.meta?.totalPages || 1;
      page += 1;
    }
    return all;
  };

  // Fetch products when store or language changes
  const fetchProducts = async () => {
    if (!selectedStore || !selectedLanguage) return;

    try {
      setLoading(true);

      const singleBrand =
        filterCarBrands.length === 1 ? filterCarBrands[0] : undefined;
      const singleModel =
        filterCarModels.length === 1 ? filterCarModels[0] : undefined;

      const serverSortable =
        sortKey === "price" ||
        sortKey === "stockQuantity" ||
        sortKey === "createdAt";

      let isActiveParam: boolean | undefined;
      if (filterStatuses.length === 1 && filterStatuses[0] === "active") {
        isActiveParam = true;
      } else if (filterStatuses.length === 1 && filterStatuses[0] === "archived") {
        isActiveParam = false;
      }

      const needsClientPipeline =
        filterCarBrands.length > 1 ||
        filterCarModels.length > 1 ||
        filterCarBrands.length === 0 && filterCarModels.length > 0 ||
        completenessFilters.length > 0 ||
        filterStatuses.some((s) => s === "draft" || s === "coming_soon") ||
        filterStatuses.length > 1 ||
        Boolean(dateAddedFrom || dateAddedTo || dateUpdatedFrom || dateUpdatedTo) ||
        sortKey === "updatedAt" ||
        (filterCarTrim !== "any" && Boolean(singleBrand && singleModel));

      const effectiveProductTypeId =
        filterProductType !== "any" ? filterProductType : undefined;

      const baseParams = {
        storeId: selectedStore.id,
        languageId: selectedLanguage.id,
        search: debouncedSearchQuery || undefined,
        productTypeId: effectiveProductTypeId,
        categoryId:
          filterCategories.length > 0 ? filterCategories : undefined,
        subCategoryId:
          filterSubCategories.length > 0 ? filterSubCategories : undefined,
        carBrand: singleBrand,
        carModel: singleModel,
        carId:
          singleBrand && singleModel
            ? getCarIdFromBrandModel(singleBrand, singleModel)
            : undefined,
        carYear: filterCarYear !== "any" ? parseInt(filterCarYear) : undefined,
        isActive: isActiveParam,
        sortBy: serverSortable ? sortKey! : "createdAt",
        sortOrder: sortKey && serverSortable ? sortOrder : "desc",
      };

      if (needsClientPipeline) {
        const all = await fetchAllProductPages(baseParams);
        let compatMap = brandModelCompatMap;

        if (filterCarTrim !== "any" && singleBrand && singleModel) {
          const missing = all.filter((p) => !compatMap[p.id]);
          if (missing.length > 0) {
            const loaded = await Promise.all(
              missing.map(async (p) => {
                try {
                  const comps =
                    await productCarCompatibilityService.listCompatibilities(
                      p.id
                    );
                  return [p.id, comps] as const;
                } catch {
                  return [p.id, [] as ProductCarCompatibility[]] as const;
                }
              })
            );
            compatMap = { ...compatMap, ...Object.fromEntries(loaded) };
            setBrandModelCompatMap(compatMap);
          }
        }

        const filtered = applyClientFilters(mapDisplay(all), compatMap);
        setFilteredAllProducts(filtered);
        const start = (currentPage - 1) * rowsPerPage;
        setProducts(filtered.slice(start, start + rowsPerPage));
        setTotalProducts(filtered.length);
        setSelectedIds((ids) =>
          ids.filter((id) => filtered.some((p) => p.id === id))
        );
        return;
      }

      const response = await productService.listProducts({
        ...baseParams,
        page: currentPage,
        limit: rowsPerPage,
      });

      const mapped = mapDisplay(response.data);
      setFilteredAllProducts(mapped);
      setProducts(mapped);
      setTotalProducts(response.meta?.total ?? 0);
      setSelectedIds((ids) =>
        ids.filter((id) => mapped.some((p) => p.id === id))
      );
    } catch (error: any) {
      console.error("Failed to fetch products:", error);
      toast.error("Error", {
        description: error.message || "Failed to fetch products",
      });
    } finally {
      setLoading(false);
    }
  };

  // Debounce search query
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 500);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Fetch products when page, filters, or store/language changes
  useEffect(() => {
    if (authLoading || !isAuthenticated) return;

    if (selectedStore && selectedLanguage) {
      fetchProducts();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    authLoading,
    isAuthenticated,
    selectedStore,
    selectedLanguage,
    debouncedSearchQuery,
    filterProductType,
    filterCategories,
    filterSubCategories,
    filterCarBrands,
    filterCarModels,
    filterCarTrim,
    filterCarYear,
    filterStatuses,
    completenessFilters,
    dateAddedFrom,
    dateAddedTo,
    dateUpdatedFrom,
    dateUpdatedTo,
    sortKey,
    sortOrder,
    currentPage,
    rowsPerPage,
  ]);

  // Reset to page 1 when search or filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [
    debouncedSearchQuery,
    filterProductType,
    filterCategories,
    filterSubCategories,
    filterCarBrands,
    filterCarModels,
    filterCarTrim,
    filterCarYear,
    filterStatuses,
    completenessFilters,
    dateAddedFrom,
    dateAddedTo,
    dateUpdatedFrom,
    dateUpdatedTo,
    sortKey,
    sortOrder,
  ]);

  // Fetch categories when product type filter changes
  useEffect(() => {
    const fetchFilteredCategories = async () => {
      if (!selectedStore || !selectedLanguage) return;

      try {
        const fetchedCategories = await categoryService.listCategories({
          storeId: selectedStore.id,
          languageId: selectedLanguage.id,
          productTypeId:
            filterProductType !== "any" ? filterProductType : undefined,
          isActive: true,
          includeSubcategories: true,
          limit: 100,
        });

        const categoriesWithNames = fetchedCategories.map((cat) => ({
          ...cat,
          name: categoryService.getCategoryName(cat, selectedLanguage.code),
          subcategories: cat.subcategories?.map((sub) => ({
            ...sub,
            name: categoryService.getCategoryName(sub, selectedLanguage.code),
          })),
        }));

        setCategories(categoriesWithNames);
        setFilterCategories([]);
        setFilterSubCategories([]);
      } catch (error: any) {
        console.error("Failed to fetch filtered categories:", error);
      }
    };

    fetchFilteredCategories();
  }, [filterProductType, selectedStore, selectedLanguage]);

  // Fetch car models when brand selection changes
  useEffect(() => {
    const fetchModels = async () => {
      if (filterCarBrands.length === 1 && selectedStore) {
        try {
          const cars = await carService.listCars({
            store_id: selectedStore.id,
            brand: filterCarBrands[0],
            limit: 1000,
          });
          const models = [...new Set(cars.map((car) => car.model))].sort();
          setCarModels(models);
        } catch (error) {
          console.error("Failed to fetch car models:", error);
          setCarModels([]);
        }
      } else if (filterCarBrands.length > 1 && selectedStore) {
        try {
          const nested = await Promise.all(
            filterCarBrands.map((brand) =>
              carService.listCars({
                store_id: selectedStore.id,
                brand,
                limit: 1000,
              })
            )
          );
          const models = [
            ...new Set(nested.flat().map((car) => car.model)),
          ].sort();
          setCarModels(models);
        } catch {
          setCarModels([]);
        }
      } else {
        setCarModels([]);
        setFilterCarModels([]);
        setFilterCarTrim("any");
        setFilterCarYear("any");
        setCarTrims([]);
        setBrandModelCompatMap({});
      }
    };
    fetchModels();
  }, [filterCarBrands, selectedStore]);

  // Fetch trims when exactly one brand + one model selected
  useEffect(() => {
    let cancelled = false;

    const fetchTrims = async () => {
      if (
        filterCarBrands.length !== 1 ||
        filterCarModels.length !== 1 ||
        !selectedStore ||
        !selectedLanguage
      ) {
        setCarTrims([]);
        setFilterCarTrim("any");
        setBrandModelCompatMap({});
        setLoadingFilterTrims(false);
        return;
      }

      const brand = filterCarBrands[0];
      const model = filterCarModels[0];
      setLoadingFilterTrims(true);
      try {
        const productList = await productService.listProducts({
          storeId: selectedStore.id,
          languageId: selectedLanguage.id,
          carBrand: brand,
          carModel: model,
          carYear:
            filterCarYear !== "any" ? parseInt(filterCarYear, 10) : undefined,
          page: 1,
          limit: 100,
        });
        const products = Array.isArray(productList.data)
          ? productList.data
          : [];

        const compatEntries = await Promise.all(
          products.map(async (product) => {
            try {
              const comps =
                await productCarCompatibilityService.listCompatibilities(
                  product.id
                );
              return [product.id, comps] as const;
            } catch {
              return [product.id, [] as ProductCarCompatibility[]] as const;
            }
          })
        );

        if (cancelled) return;

        const compatMap = Object.fromEntries(compatEntries);
        setBrandModelCompatMap(compatMap);

        const brandL = brand.toLowerCase();
        const modelL = model.toLowerCase();
        const trimsWithProducts = [
          ...new Set(
            compatEntries.flatMap(([, comps]) =>
              comps
                .filter(
                  (c) =>
                    (c.carBrand || "").toLowerCase() === brandL &&
                    (c.carModel || "").toLowerCase() === modelL
                )
                .map((c) => (c.trim || "").trim())
                .filter(Boolean)
            )
          ),
        ].sort((a, b) => a.localeCompare(b));

        setCarTrims(trimsWithProducts);
        setFilterCarTrim((current) =>
          current !== "any" && !trimsWithProducts.includes(current)
            ? "any"
            : current
        );
      } catch (error) {
        if (!cancelled) {
          console.error("Failed to fetch car trims:", error);
          setCarTrims([]);
          setBrandModelCompatMap({});
        }
      } finally {
        if (!cancelled) {
          setLoadingFilterTrims(false);
        }
      }
    };

    fetchTrims();
    return () => {
      cancelled = true;
    };
  }, [
    filterCarBrands,
    filterCarModels,
    filterCarYear,
    selectedStore,
    selectedLanguage,
  ]);

  const handleStoreChange = (storeId: string) => {
    const store = stores.find((s) => s.id === storeId);
    if (store) {
      setSelectedStore(store);
      settingsService.setSelectedStore(storeId);
      setCurrentPage(1); // Reset to first page
      toast.success("Store Changed", {
        description: `Switched to ${store.name}`,
      });
    }
  };

  const [formData, setFormData] = useState({
    itemCode: "",
    name: "",
    nameAr: "",
    sellingPrice: "",
    productType: "", // Product type ID from database
    carMake: "",
    carModel: "",
    carYearFrom: "",
    carYearTo: "",
    description: "",
    descriptionAr: "",
    quantity: "",
    material: "",
    category: "",
    subCategory: "",
    color: "",
    brand: "",
    size: "",
  });

  /** Fitment based on the selected form product type. */
  const formProductTypeCode =
    productTypes.find((pt) => pt.id === formData.productType)?.code ?? null;
  const formRequiresFitment = productTypeRequiresFitment(formProductTypeCode);

  const filteredCompatibleCars = useMemo(() => {
    const q = carSearch.trim().toLowerCase();
    if (!q) return availableCars;
    return availableCars.filter((car) =>
      `${car.brand} ${car.model}`.toLowerCase().includes(q),
    );
  }, [availableCars, carSearch]);

  // Remove old vehicle makes filtering logic - will be handled by API
  // Categories and subcategories will come from API in future

  // Fetch categories for the modal when product type in form changes
  useEffect(() => {
    const fetchModalCategories = async () => {
      if (!selectedStore || !selectedLanguage || !isDialogOpen) return;

      try {
        const fetchedCategories = await categoryService.listCategories({
          storeId: selectedStore.id,
          languageId: selectedLanguage.id,
          productTypeId: formData.productType || undefined,
          isActive: true,
          includeSubcategories: true,
          limit: 100,
        });

        const categoriesWithNames = fetchedCategories.map((cat) => ({
          ...cat,
          name: categoryService.getCategoryName(cat, selectedLanguage.code),
          subcategories: cat.subcategories?.map((sub) => ({
            ...sub,
            name: categoryService.getCategoryName(sub, selectedLanguage.code),
          })),
        }));

        setModalCategories(categoriesWithNames);

        // Reset category and subcategory when product type changes
        if (formData.productType) {
          setFormData((prev) => ({ ...prev, category: "", subCategory: "" }));
        }
      } catch (error: any) {
        console.error("Failed to fetch modal categories:", error);
      }
    };

    fetchModalCategories();
  }, [formData.productType, selectedStore, selectedLanguage, isDialogOpen]);

  // Fetch subcategories when category in form changes
  useEffect(() => {
    if (formData.category && formData.category !== "") {
      const selectedCategory = modalCategories.find(
        (cat) => cat.id === formData.category,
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
      setFormData((prev) => ({ ...prev, subCategory: "" }));
    }
  }, [formData.category, modalCategories, selectedLanguage]);

  // For now, products page will display data from API
  // Editing functionality will be added in next steps

  const handleOpenDialog = async (product?: Product) => {
    if (product) {
      let productToEdit = product;

      if (selectedLanguage) {
        try {
          productToEdit = await productService.getProductById(
            product.id,
            selectedLanguage.id,
          );
        } catch (error) {
          console.error("Failed to fetch full product for editing:", error);
        }
      }

      const english = productToEdit.translations?.find((t) => t.languageCode === "en");
      const arabic = productToEdit.translations?.find((t) => t.languageCode === "ar");

      setEditingProduct(productToEdit);
      setIsComingSoon(
        productToEdit.stockQuantity === COMING_SOON_STOCK_QUANTITY &&
          (!productToEdit.variants || productToEdit.variants.length === 0),
      );
      setFormData({
        itemCode: productToEdit.itemCode,
        name: english?.name || productToEdit.name || "",
        nameAr: arabic?.name || "",
        descriptionAr: arabic?.description || "",
        sellingPrice: productToEdit.price.toString(),
        productType: productToEdit.productTypeId || "",
        carMake: "",
        carModel: "",
        carYearFrom: "",
        carYearTo: "",
        description: english?.description || productToEdit.description || "",
        quantity: getEffectiveStockQuantity(productToEdit).toString(),
        material: productToEdit.material || "",
        category: productToEdit.categoryId,
        subCategory: productToEdit.subCategoryId || "",
        color: productToEdit.color || "",
        brand: "",
        size: "",
      });

      const productVariants = productToEdit.variants ?? [];
      setHasVariants(productVariants.length > 0);
      setVariants(
        productVariants.map((variant) => ({
          id: variant.id || variant.sku || Date.now().toString(),
          sku: variant.sku,
          size: variant.size || undefined,
          color: variant.color || undefined,
          priceAdjustment: variant.priceAdjustment,
          stockQuantity: variant.stockQuantity,
          mainImage: variant.mainImage || undefined,
          images: variant.images,
          isActive: variant.isActive,
        })),
      );

      // Populate existing images for preview
      const existingImages: ProductImage[] = [];
      let imageIdCounter = 1;

      if (productToEdit.mainImage) {
        existingImages.push({
          id: `existing-main-${imageIdCounter++}`,
          url: productToEdit.mainImage,
          isPrimary: true,
          isSecondary: false,
        });
      }

      if (productToEdit.secondaryImage) {
        existingImages.push({
          id: `existing-secondary-${imageIdCounter++}`,
          url: productToEdit.secondaryImage,
          isPrimary: false,
          isSecondary: true,
        });
      }

      if (productToEdit.images && productToEdit.images.length > 0) {
        productToEdit.images.forEach((imgUrl) => {
          existingImages.push({
            id: `existing-gallery-${imageIdCounter++}`,
            url: imgUrl,
            isPrimary: false,
            isSecondary: false,
          });
        });
      }

      setUploadedImages(existingImages);

      // Set selected car compatibility if available
      if (
        productToEdit.carCompatibility &&
        productToEdit.carCompatibility.length > 0
      ) {
        setSelectedCarCompatibility(
          productToEdit.carCompatibility.map((cc) => ({
            carId: cc.carId,
            yearFrom: cc.carYearFrom || undefined,
            yearTo: cc.carYearTo || undefined,
          })),
        );
      } else {
        setSelectedCarCompatibility([]);
      }

      // Load car compatibilities for existing product
      if (productToEdit.id) {
        await loadCompatibilities(productToEdit.id);
      }

      // Fetch available cars for the selected store
      if (selectedStore) {
        try {
          const cars = await carService.listCars({
            store_id: selectedStore.id,
            limit: 1000,
          });
          setAvailableCars(cars || []);
        } catch (error) {
          console.error("Error fetching cars:", error);
          setAvailableCars([]);
        }
      }
    } else {
      setEditingProduct(null);
      setIsComingSoon(false);
      setFormData({
        itemCode: "",
        name: "",
        sellingPrice: "",
        productType: "",
        carMake: "",
        carModel: "",
        carYearFrom: "",
        carYearTo: "",
        description: "",
        quantity: "",
        material: "",
        category: "",
        subCategory: "",
        color: "",
        brand: "",
        size: "",
      });
      setUploadedImages([]);
      setSelectedCarCompatibility([]);

      // Fetch available cars for the selected store
      if (selectedStore) {
        try {
          const cars = await carService.listCars({
            store_id: selectedStore.id,
            limit: 1000, // Get all cars for the store
          });
          setAvailableCars(cars || []);
        } catch (error) {
          console.error("Error fetching cars:", error);
          setAvailableCars([]);
        }
      }
    }
    setIsDialogOpen(true);
  };

  const handleCloseDialog = () => {
    setIsDialogOpen(false);
    setEditingProduct(null);
    setSelectedCarCompatibility([]);
    setCarPickerOpen(false);
    setCarSearch("");
    setIsComingSoon(false);
    setHasVariants(false);
    setVariants([]);
    setCompatibilities([]);
    setShowCompatibilityDialog(false);
    setManagerInitialCar(null);
    setFormData({
      itemCode: "",
      name: "",
      sellingPrice: "",
      productType: "",
      carMake: "",
      carModel: "",
      carYearFrom: "",
      carYearTo: "",
      description: "",
      quantity: "",
      material: "",
      category: "",
      subCategory: "",
      color: "",
      brand: "",
      size: "",
    });
    setUploadedImages([]);
  };

  // Load car compatibilities for a product
  const loadCompatibilities = async (productId: string) => {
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

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files) {
      Array.from(files).forEach((file) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          setUploadedImages((prev) => {
            const newImage: ProductImage = {
              id: Date.now().toString() + Math.random(),
              url: reader.result as string,
              isPrimary: prev.length === 0, // Only first image is primary
              isSecondary: false,
            };
            return [...prev, newImage];
          });
        };
        reader.readAsDataURL(file);
      });
    }
  };

  const handleRemoveImage = (imageId: string) => {
    setUploadedImages((prev) => {
      const updated = prev.filter((img) => img.id !== imageId);
      if (updated.length > 0 && !updated.some((img) => img.isPrimary)) {
        updated[0].isPrimary = true;
      }
      return updated;
    });
  };

  const handleSetPrimary = (imageId: string) => {
    setUploadedImages((prev) =>
      prev.map((img) => ({
        ...img,
        isPrimary: img.id === imageId,
      })),
    );
  };

  const handleToggleSecondary = (imageId: string) => {
    setUploadedImages((prev) => {
      const clickedImage = prev.find((img) => img.id === imageId);
      const isCurrentlySecondary = clickedImage?.isSecondary;

      return prev.map((img) => ({
        ...img,
        isSecondary: img.id === imageId ? !isCurrentlySecondary : false,
      }));
    });
  };

  // Variant management functions
  const handleOpenVariantDialog = (variant?: any) => {
    if (variant) {
      setEditingVariant(variant);
      setVariantFormData({
        size: variant.size || "",
        color: variant.color || "",
        priceAdjustment: variant.priceAdjustment.toString(),
        stockQuantity: variant.stockQuantity.toString(),
        isActive: variant.isActive,
      });
    } else {
      setEditingVariant(null);
      setVariantFormData({
        size: "",
        color: "",
        priceAdjustment: "0",
        stockQuantity: "0",
        isActive: true,
      });
    }
    setIsVariantDialogOpen(true);
  };

  const handleCloseVariantDialog = () => {
    setIsVariantDialogOpen(false);
    setEditingVariant(null);
    setVariantFormData({
      size: "",
      color: "",
      priceAdjustment: "0",
      stockQuantity: "0",
      isActive: true,
    });
  };

  const handleSaveVariant = () => {
    const variantData = {
      id: editingVariant?.id || Date.now().toString(),
      sku: editingVariant?.sku || "", // Keep existing SKU or empty for new variants (backend will generate)
      size: variantFormData.size || undefined,
      color: variantFormData.color || undefined,
      priceAdjustment: parseFloat(variantFormData.priceAdjustment),
      stockQuantity: parseInt(variantFormData.stockQuantity),
      isActive: variantFormData.isActive,
    };

    if (editingVariant) {
      setVariants((prev) =>
        prev.map((v) => (v.id === editingVariant.id ? variantData : v)),
      );
    } else {
      setVariants((prev) => [...prev, variantData]);
    }

    handleCloseVariantDialog();
  };

  const handleDeleteVariant = (variantId: string) => {
    setVariants((prev) => prev.filter((v) => v.id !== variantId));
  };

  const handleSaveProduct = async () => {
    if (!selectedStore || !selectedLanguage) {
      toast.error("Error", {
        description: "Please select a store and language",
      });
      return;
    }

    // Validation for English fields
    if (
      !formData.itemCode ||
      !formData.name ||
      !formData.sellingPrice ||
      (!hasVariants && !formData.quantity)
    ) {
      toast.error("Validation Error", {
        description:
          "Please fill in all required English fields (Item Code, Name, Price" +
          (!hasVariants ? ", Quantity" : "") +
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

    if (!formData.category) {
      toast.error("Validation Error", {
        description: "Please enter a category ID",
      });
      return;
    }

    // Validate variants if enabled
    if (hasVariants && variants.length === 0) {
      toast.error("Validation Error", {
        description: "Please add at least one variant",
      });
      return;
    }

    // Validate car compatibility for vehicle-fitment types (only for new products)
    if (
      !editingProduct &&
      formRequiresFitment &&
      selectedCarCompatibility.length === 0
    ) {
      toast.error("Validation Error", {
        description: "Please select the compatible car for this product",
      });
      return;
    }

    try {
      setLoading(true);

      // Get language IDs
      const englishLangId = getEnglishLanguageId(languages);
      const arabicLangId = getArabicLanguageId(languages);

      // Prepare product data according to new API structure (without images initially)
      const productData: any = {
        itemCode: formData.itemCode,
        storeId: selectedStore.id,
        categoryId: formData.category,
        subCategoryId: formData.subCategory || undefined,
        price: parseFloat(formData.sellingPrice),
        stockQuantity: hasVariants
          ? sumVariantStock(variants)
          : parseInt(formData.quantity),
        brand: formData.brand || undefined, // Always include brand if provided
        size: !hasVariants ? formData.size || undefined : undefined, // Only for non-variant products
        productTypeId: formData.productType || undefined, // Product type ID from database
        isActive: true,
        adminUserId: user?.userId,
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
        specifications:
          formData.material || (!hasVariants && formData.color)
            ? [
                // Material is always a specification (product-level, same for all variants)
                ...(formData.material
                  ? [
                      {
                        languageId: englishLangId,
                        specKey: "material",
                        specValue: formData.material,
                        specType: "text" as const,
                        isFilterable: true,
                      },
                    ]
                  : []),
                // Color is only a specification for non-variant products
                // For variant products, color is per variant
                ...(!hasVariants && formData.color
                  ? [
                      {
                        languageId: englishLangId,
                        specKey: "color",
                        specValue: formData.color,
                        specType: "text" as const,
                        isFilterable: true,
                      },
                    ]
                  : []),
              ]
            : undefined,
        // Add car compatibility for vehicle-fitment product types with year ranges
        carCompatibility:
          formRequiresFitment && selectedCarCompatibility.length > 0
            ? selectedCarCompatibility.slice(0, 1).map((compat) => ({
                carId: compat.carId,
                yearFrom: compat.yearFrom,
                yearTo: compat.yearTo,
              }))
            : undefined,
      };

      // Add variants if enabled
      if (hasVariants && variants.length > 0) {
        productData.variants = variants.map((v) => ({
          ...(v.sku && { sku: v.sku }), // Only include SKU if it exists (for updates)
          size: v.size || undefined,
          color: v.color || undefined,
          priceAdjustment: v.priceAdjustment,
          stockQuantity: v.stockQuantity,
          mainImage: v.mainImage || undefined,
          images: v.images && v.images.length > 0 ? v.images : undefined,
          isActive: v.isActive,
        }));
      }

      let savedProduct;

      if (editingProduct) {
        // Editing must not publish an archived product
        delete productData.isActive;
        // Only send stock and price that were changed here: orders may have come in
        // since this dialog opened, and old numbers would put sold items back.
        if (parseFloat(formData.sellingPrice) === Number(editingProduct.price)) {
          delete productData.price;
        }
        const savedVariants = editingProduct.variants ?? [];
        if (hasVariants) {
          delete productData.stockQuantity;
          const pick = (v: any) =>
            JSON.stringify([v.sku, v.size || null, v.color || null, Number(v.priceAdjustment), v.stockQuantity, v.isActive, v.mainImage || null, v.images ?? []]);
          const sameVariants =
            variants.length === savedVariants.length &&
            variants.every((v, i) => pick(v) === pick(savedVariants[i]));
          if (sameVariants) delete productData.variants;
        } else if (
          savedVariants.length === 0 &&
          parseInt(formData.quantity) === getEffectiveStockQuantity(editingProduct)
        ) {
          delete productData.stockQuantity;
        }

        // Update existing product
        savedProduct = await productService.updateProduct(
          editingProduct.id,
          productData,
        );
      } else {
        // Create new product first
        savedProduct = await productService.createProduct(productData);
      }

      // Upload images after product is created/updated
      // Photos the product already has keep their place; only new ones are uploaded
      const savedUrls = new Set([
        editingProduct?.mainImage,
        editingProduct?.secondaryImage,
        ...(editingProduct?.images ?? []),
      ]);
      if (uploadedImages.length > 0 && savedProduct) {
        const primaryImage = uploadedImages.find(
          (img) => img.isPrimary && img.url !== editingProduct?.mainImage,
        );
        const secondaryImage = uploadedImages.find(
          (img) => img.isSecondary && img.url !== editingProduct?.secondaryImage,
        );
        const galleryImages = uploadedImages.filter(
          (img) => !img.isPrimary && !img.isSecondary && !savedUrls.has(img.url),
        );

        // Upload primary image
        if (primaryImage) {
          const blob = await fetch(primaryImage.url).then((r) => r.blob());
          const file = new File([blob], "main.jpg", { type: "image/jpeg" });
          await uploadService.uploadImage(
            file,
            "product",
            savedProduct.id,
            "main_image",
          );
        }

        // Upload secondary image
        if (secondaryImage) {
          const blob = await fetch(secondaryImage.url).then((r) => r.blob());
          const file = new File([blob], "secondary.jpg", {
            type: "image/jpeg",
          });
          await uploadService.uploadImage(
            file,
            "product",
            savedProduct.id,
            "secondary_image",
          );
        }

        // Upload gallery images
        for (const [index, galleryImage] of galleryImages.entries()) {
          const blob = await fetch(galleryImage.url).then((r) => r.blob());
          const file = new File([blob], `gallery-${index}.jpg`, {
            type: "image/jpeg",
          });
          await uploadService.uploadImage(
            file,
            "product",
            savedProduct.id,
            "images",
          );
        }
      }

      toast.success("Success", {
        description: editingProduct
          ? "Product updated successfully"
          : selectedCarCompatibility.length > 0
            ? "Product created. Open the product to manage trims per car."
            : "Product created successfully",
      });

      handleCloseDialog();

      // If already on page 1, manually trigger fetchProducts, otherwise setCurrentPage will trigger it
      if (currentPage === 1) {
        fetchProducts();
      } else {
        setCurrentPage(1);
      }
    } catch (error: any) {
      console.error("Failed to create product:", error);
      toast.error("Error", {
        description: error.message || "Failed to create product",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteProduct = async () => {
    if (!deleteProduct) return;

    try {
      setLoading(true);
      await productService.deleteProduct(deleteProduct.id);

      toast.success("Success", {
        description: `Product "${deleteProduct.name}" deleted successfully`,
      });

      setDeleteProduct(null);

      // Refresh the product list
      if (currentPage === 1) {
        fetchProducts();
      } else {
        setCurrentPage(1);
      }
    } catch (error: any) {
      console.error("Failed to delete product:", error);
      toast.error("Error", {
        description: error.message || "Failed to delete product",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFile(file);
    setImportResults(null);
    try {
      const text = await file.text();
      const existing = new Set(
        (filteredAllProducts.length ? filteredAllProducts : products).map(
          (p) => p.itemCode
        )
      );
      // Prefer scanning catalog item codes from a full fetch when possible
      if (selectedStore && selectedLanguage) {
        try {
          const all = await fetchAllProductPages({
            storeId: selectedStore.id,
            languageId: selectedLanguage.id,
            productTypeId:
              filterProductType !== "any" ? filterProductType : undefined,
          });
          all.forEach((p) => existing.add(p.itemCode));
        } catch {
          /* use page set */
        }
      }
      setImportPreview(buildImportPreview(text, existing));
    } catch (err: any) {
      toast.error("Could not read CSV", {
        description: err?.message || "Invalid file",
      });
      setImportPreview(null);
    }
  };

  const handleImportProducts = async () => {
    if (!importPreview || !selectedStore || !selectedLanguage) return;
    const validRows = importPreview.filter((r) => r.valid);
    if (validRows.length === 0) {
      toast.error("No valid rows to import");
      return;
    }
    if (!languages.length) {
      toast.error("Languages not loaded");
      return;
    }

    setImportCommitting(true);
    let success = 0;
    const errors: string[] = [];
    try {
      for (const row of validRows) {
        try {
          if (row.action === "update") {
            errors.push(
              `Row ${row.rowNumber}: update by itemCode (${row.itemCode}) skipped — use Export + edit in admin for updates`
            );
            continue;
          }
          const categoryId =
            categories.find(
              (c) =>
                (c.name || "").toLowerCase() === row.category.toLowerCase()
            )?.id || categories[0]?.id;
          if (!categoryId) {
            errors.push(
              `Row ${row.rowNumber}: no matching category for "${row.category}"`
            );
            continue;
          }
          await productService.createProduct({
            itemCode: row.itemCode,
            storeId: selectedStore.id,
            categoryId,
            price: row.sellingPrice ?? 0,
            stockQuantity: row.quantity ?? 0,
            isActive: true,
            translations: [
              {
                languageId: selectedLanguage.id,
                name: row.name,
                description: row.raw.description || undefined,
              },
            ],
          });
          success += 1;
        } catch (err: any) {
          errors.push(
            `Row ${row.rowNumber} (${row.itemCode}): ${err?.message || "failed"}`
          );
        }
      }
      setImportResults({
        success,
        failed: errors.length,
        errors,
      });
      toast.success("Import finished", {
        description: `${success} created, ${errors.length} issues`,
      });
      fetchProducts();
    } finally {
      setImportCommitting(false);
    }
  };

  const handleExportFiltered = async () => {
    if (!selectedStore || !selectedLanguage) return;
    setExporting(true);
    try {
      let rows = filteredAllProducts;
      // If current page-only (server mode), re-fetch full filtered set
      if (totalProducts > rows.length) {
        const singleBrand =
          filterCarBrands.length === 1 ? filterCarBrands[0] : undefined;
        const singleModel =
          filterCarModels.length === 1 ? filterCarModels[0] : undefined;
        const all = await fetchAllProductPages({
          storeId: selectedStore.id,
          languageId: selectedLanguage.id,
          search: debouncedSearchQuery || undefined,
          productTypeId:
            filterProductType !== "any" ? filterProductType : undefined,
          categoryId:
            filterCategories.length > 0 ? filterCategories : undefined,
          subCategoryId:
            filterSubCategories.length > 0 ? filterSubCategories : undefined,
          carBrand: singleBrand,
          carModel: singleModel,
          carYear:
            filterCarYear !== "any" ? parseInt(filterCarYear) : undefined,
        });
        rows = applyClientFilters(mapDisplay(all));
      }

      downloadCsv(
        `products-export-${new Date().toISOString().slice(0, 10)}.csv`,
        [
          "itemCode",
          "name",
          "price",
          "stock",
          "status",
          "categoryId",
          "createdAt",
          "updatedAt",
          "storefrontUrl",
        ],
        rows.map((p) => [
          p.itemCode,
          p.name || "",
          String(p.price),
          String(getEffectiveStockQuantity(p)),
          getCatalogStatus(p),
          p.categoryId || "",
          p.createdAt,
          p.updatedAt,
          buildStorefrontProductUrl(p),
        ])
      );
      toast.success("Export ready", {
        description: `${rows.length} products from the current filtered view`,
      });
    } catch (err: any) {
      toast.error("Export failed", {
        description: err?.message || "Could not export",
      });
    } finally {
      setExporting(false);
    }
  };

  const handleBulkUpdate = async () => {
    if (selectedIds.length === 0) return;
    const price = bulkPrice.trim() ? Number(bulkPrice) : null;
    const stock = bulkStock.trim() ? Number(bulkStock) : null;
    if (price === null && stock === null) {
      toast.error("Enter a price and/or stock value");
      return;
    }
    if (price !== null && (Number.isNaN(price) || price < 0)) {
      toast.error("Invalid price");
      return;
    }
    if (stock !== null && (Number.isNaN(stock) || stock < 0)) {
      toast.error("Invalid stock");
      return;
    }

    setBulkSaving(true);
    let ok = 0;
    const errors: string[] = [];
    try {
      for (const id of selectedIds) {
        try {
          const payload: { price?: number; stockQuantity?: number } = {};
          if (price !== null) payload.price = price;
          if (stock !== null) payload.stockQuantity = stock;
          await productService.updateProduct(id, payload);
          ok += 1;
        } catch (err: any) {
          errors.push(`${id}: ${err?.message || "failed"}`);
        }
      }
      if (errors.length > 0) {
        toast.error(`${errors.length} of ${selectedIds.length} products were not updated`, {
          description: errors.slice(0, 3).join("\n"),
        });
      }
      if (ok > 0) toast.success(`Updated ${ok} products`);
      setIsBulkDialogOpen(false);
      setBulkPrice("");
      setBulkStock("");
      setSelectedIds([]);
      fetchProducts();
    } finally {
      setBulkSaving(false);
    }
  };

  const toggleSortColumn = (key: Exclude<ProductSortKey, null>) => {
    const next = cycleSort(sortKey, sortOrder, key);
    setSortKey(next.key);
    setSortOrder(next.order);
  };

  const SortableTh = ({
    label,
    column,
  }: {
    label: string;
    column: Exclude<ProductSortKey, null>;
  }) => {
    const active = sortKey === column;
    const Icon = !active
      ? ArrowUpDown
      : sortOrder === "asc"
        ? ArrowUp
        : ArrowDown;
    return (
      <th className="text-left py-3 px-4">
        <button
          type="button"
          onClick={() => toggleSortColumn(column)}
          className="inline-flex items-center gap-1.5 font-semibold hover:text-foreground"
        >
          {label}
          <Icon
            size={14}
            className={active ? "text-primary" : "text-muted-foreground"}
          />
        </button>
      </th>
    );
  };

  const handleDownloadTemplate = () => {
    const headers = [
      "itemCode",
      "name",
      "sellingPrice",
      "productType",
      "carMake",
      "carModel",
      "carYearFrom",
      "carYearTo",
      "description",
      "quantity",
      "material",
      "category",
      "subCategory",
      "color",
    ];
    const sampleData = [
      "600001",
      "3 SERIES HEADLIGHT TRIM",
      "20.000",
      "car-parts",
      "BMW",
      "Series 3",
      "2019",
      "2022",
      "Premium headlight trim",
      "10",
      "ABS PLASTIC",
      "Exterior",
      "Headlight Trim",
      "Carbon Fiber",
    ];

    const csvContent = headers.join(",") + "\n" + sampleData.join(",");
    const blob = new Blob([csvContent], { type: "text/csv" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "products_import_template.csv";
    a.click();
    window.URL.revokeObjectURL(url);
  };

  const handleCloseImportDialog = () => {
    setIsImportDialogOpen(false);
    setImportFile(null);
    setImportResults(null);
    setImportPreview(null);
    if (importFileInputRef.current) {
      importFileInputRef.current.value = "";
    }
  };

  const getStockStatus = (quantity: number) => {
    if (quantity === 0)
      return { label: "Out of Stock", className: "bg-red-900/30 text-red-300" };
    if (quantity <= 5)
      return {
        label: "Low Stock",
        className: "bg-yellow-900/30 text-yellow-300",
      };
    return { label: "In Stock", className: "bg-green-900/30 text-green-300" };
  };

  const getPrimaryImage = (images: ProductImage[]) => {
    return (
      images.find((img) => img.isPrimary)?.url ||
      images[0]?.url ||
      "/placeholder.svg"
    );
  };

  if (storesLoading || !selectedStore || !selectedLanguage) {
    return (
      <LoadingState
        variant="full"
        label={storesLoading ? "Loading stores…" : "Initializing…"}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:justify-between sm:items-start">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-bold">Products</h1>
          <p className="text-muted-foreground mt-1 text-sm sm:text-base">
            Manage your automotive accessories inventory
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button
            variant="outline"
            className="gap-2"
            onClick={handleExportFiltered}
            disabled={exporting || totalProducts === 0}
          >
            {exporting ? (
              <Loader2 size={18} className="animate-spin" />
            ) : (
              <FileDown size={18} />
            )}
            Export filtered
          </Button>
          <Button
            variant="outline"
            className="gap-2"
            onClick={() => setIsImportDialogOpen(true)}
          >
            <Upload size={18} />
            Import
          </Button>
          <Button className="gap-2" onClick={() => handleOpenDialog()}>
            <Plus size={18} />
            Add Product
          </Button>
        </div>
      </div>

      {/* Store Selector (language is auto-selected; not shown in UI) */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-wrap gap-4">
            <div className="flex-1 min-w-[200px] space-y-2">
              <Label className="flex items-center gap-2">
                <StoreIcon size={16} />
                Store
              </Label>
              <Select
                value={selectedStore?.id || ""}
                onValueChange={handleStoreChange}
                disabled={stores.length === 0}
              >
                <SelectTrigger className="w-full">
                  <SelectValue
                    placeholder={
                      stores.length === 0
                        ? "No stores available"
                        : "Select store"
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {stores.map((store) => (
                    <SelectItem key={store.id} value={store.id}>
                      {store.name} ({store.currencyCode})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Filters - Row 1: Search and Vehicle Filters */}
      <div className="space-y-4">
        <div className="flex gap-4">
          <div className="flex-1 min-w-[250px] relative">
            <br />
            <Search
              className="absolute text-muted-foreground mx-[11px] my-1.5 mt-2 mb-2"
              size={18}
            />
            <Input
              placeholder="Search by name or item code..."
              className="pl-10 w-full"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        {/* Product Type tabs */}
        <Tabs
          value={filterProductType}
          onValueChange={(value) => {
            setFilterProductType(value);
            setFilterCategories([]);
            setFilterSubCategories([]);
          }}
        >
          <TabsList className="h-auto flex-wrap">
            <TabsTrigger value="any">All Types</TabsTrigger>
            {productTypes
              .filter((pt) => pt.isActive)
              .sort((a, b) => a.sortOrder - b.sortOrder)
              .map((type) => (
                <TabsTrigger key={type.id} value={type.id}>
                  {type?.translations?.find(
                    (t) => t.languageCode === selectedLanguage.code,
                  )?.name ||
                    type?.translations[0]?.name ||
                    "Unnamed"}
                </TabsTrigger>
              ))}
          </TabsList>
        </Tabs>

        <CompletenessQuickFilters
          active={completenessFilters}
          onChange={(next) => {
            setCompletenessFilters(next);
            setCurrentPage(1);
          }}
        />

        <div className="flex gap-4 flex-wrap">
          <MultiSelectFilter
            label="Category"
            allLabel="All categories"
            options={categories.map((c) => ({
              value: c.id,
              label: c.name || "Unnamed",
            }))}
            selected={filterCategories}
            onChange={(next) => {
              setFilterCategories(next);
              setFilterSubCategories([]);
            }}
            disabled={categories.length === 0}
          />
          <MultiSelectFilter
            label="Subcategory"
            allLabel="All subcategories"
            options={categories
              .filter(
                (c) =>
                  filterCategories.length === 0 ||
                  filterCategories.includes(c.id)
              )
              .flatMap(
                (c) =>
                  c.subcategories?.map((sub) => ({
                    value: sub.id,
                    label: sub.name || "Unnamed",
                  })) || []
              )}
            selected={filterSubCategories}
            onChange={setFilterSubCategories}
            disabled={
              filterCategories.length === 0 ||
              !categories.some((c) =>
                filterCategories.includes(c.id)
                  ? (c.subcategories?.length || 0) > 0
                  : false
              )
            }
          />
          <MultiSelectFilter
            label="Status"
            allLabel="All statuses"
            options={(
              Object.keys(CATALOG_STATUS_LABELS) as CatalogStatus[]
            ).map((s) => ({
              value: s,
              label: CATALOG_STATUS_LABELS[s],
            }))}
            selected={filterStatuses}
            onChange={(next) => setFilterStatuses(next as CatalogStatus[])}
          />
        </div>

        <div className="flex gap-4 flex-wrap">
          <MultiSelectFilter
            label="Car Brand"
            allLabel="All brands"
            options={carBrands.map((b) => ({ value: b, label: b }))}
            selected={filterCarBrands}
            onChange={(next) => {
              setFilterCarBrands(next);
              setFilterCarModels([]);
              setFilterCarTrim("any");
              setFilterCarYear("any");
            }}
          />
          <MultiSelectFilter
            label="Car Model"
            allLabel="All models"
            options={carModels.map((m) => ({ value: m, label: m }))}
            selected={filterCarModels}
            onChange={(next) => {
              setFilterCarModels(next);
              setFilterCarTrim("any");
            }}
            disabled={filterCarBrands.length === 0 || carModels.length === 0}
          />

          <div className="flex-1 min-w-[180px] space-y-2">
            <Label className="flex items-center gap-2">
              <Filter size={16} />
              Trim
              {loadingFilterTrims && (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
              )}
            </Label>
            <Select
              value={filterCarTrim}
              onValueChange={setFilterCarTrim}
              disabled={
                filterCarBrands.length !== 1 ||
                filterCarModels.length !== 1 ||
                loadingFilterTrims
              }
            >
              <SelectTrigger className="w-full">
                {loadingFilterTrims ? (
                  <LoadingState
                    variant="compact"
                    label="Loading trims…"
                    className="text-muted-foreground"
                  />
                ) : (
                  <SelectValue
                    placeholder={
                      filterCarBrands.length !== 1 ||
                      filterCarModels.length !== 1
                        ? "Select one brand & model"
                        : "All Trims"
                    }
                  />
                )}
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="any">All Trims</SelectItem>
                {carTrims.map((trim) => (
                  <SelectItem key={trim} value={trim}>
                    {trim}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex-1 min-w-[180px] space-y-2">
            <Label className="flex items-center gap-2">
              <Calendar size={16} />
              Car Year
            </Label>
            <Select
              value={filterCarYear}
              onValueChange={setFilterCarYear}
              disabled={
                filterCarBrands.length === 0 || filterCarModels.length === 0
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue
                  placeholder={
                    filterCarModels.length === 0
                      ? "Select model first"
                      : "All Years"
                  }
                />
              </SelectTrigger>
              <SelectContent className="max-h-[300px]">
                <SelectItem value="any">All Years</SelectItem>
                {Array.from(
                  { length: 35 },
                  (_, i) => new Date().getFullYear() - 25 + i,
                ).map((year) => (
                  <SelectItem key={year} value={year.toString()}>
                    {year}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex gap-4 flex-wrap items-end">
          <div className="space-y-2">
            <Label className="text-xs">Date added</Label>
            <div className="flex gap-2">
              <Input
                type="date"
                value={dateAddedFrom}
                onChange={(e) => setDateAddedFrom(e.target.value)}
                className="w-[150px]"
              />
              <Input
                type="date"
                value={dateAddedTo}
                onChange={(e) => setDateAddedTo(e.target.value)}
                className="w-[150px]"
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label className="text-xs">Last updated</Label>
            <div className="flex gap-2">
              <Input
                type="date"
                value={dateUpdatedFrom}
                onChange={(e) => setDateUpdatedFrom(e.target.value)}
                className="w-[150px]"
              />
              <Input
                type="date"
                value={dateUpdatedTo}
                onChange={(e) => setDateUpdatedTo(e.target.value)}
                className="w-[150px]"
              />
            </div>
          </div>
          {(filterProductType !== "any" ||
            filterCategories.length > 0 ||
            filterSubCategories.length > 0 ||
            filterCarBrands.length > 0 ||
            filterCarModels.length > 0 ||
            filterCarTrim !== "any" ||
            filterCarYear !== "any" ||
            filterStatuses.length > 0 ||
            completenessFilters.length > 0 ||
            dateAddedFrom ||
            dateAddedTo ||
            dateUpdatedFrom ||
            dateUpdatedTo) && (
            <Button
              variant="outline"
              onClick={() => {
                setFilterProductType("any");
                setFilterCategories([]);
                setFilterSubCategories([]);
                setFilterCarBrands([]);
                setFilterCarModels([]);
                setFilterCarTrim("any");
                setFilterCarYear("any");
                setFilterStatuses([]);
                setCompletenessFilters([]);
                setDateAddedFrom("");
                setDateAddedTo("");
                setDateUpdatedFrom("");
                setDateUpdatedTo("");
                setSortKey(null);
              }}
            >
              Clear All Filters
            </Button>
          )}
        </div>
      </div>

      {/* Products Table */}
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
          <div>
            <CardTitle>All Products ({totalProducts})</CardTitle>
            <CardDescription>
              Manage your product catalog
              {selectedIds.length > 0
                ? ` · ${selectedIds.length} selected`
                : ""}
            </CardDescription>
          </div>
          {selectedIds.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsBulkDialogOpen(true)}
            >
              Bulk price / stock
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {loading && products.length === 0 ? (
            <LoadingState label="Loading products…" />
          ) : products.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="rounded-full bg-muted p-6 mb-4">
                <Search className="h-12 w-12 text-muted-foreground" />
              </div>
              <h3 className="text-xl font-semibold mb-2">No products found</h3>
              <p className="text-muted-foreground mb-6 max-w-md">
                {searchQuery ||
                filterProductType !== "any" ||
                filterCategories.length > 0 ||
                completenessFilters.length > 0
                  ? "Try adjusting your search or filters to find what you're looking for."
                  : "Get started by adding your first product to the inventory."}
              </p>
              <div className="flex gap-3">
                {(searchQuery ||
                  filterProductType !== "any" ||
                  filterCategories.length > 0 ||
                  completenessFilters.length > 0) && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setSearchQuery("");
                      setFilterProductType("any");
                      setFilterCategories([]);
                      setFilterSubCategories([]);
                      setFilterCarBrands([]);
                      setFilterCarModels([]);
                      setCompletenessFilters([]);
                      setFilterStatuses([]);
                    }}
                  >
                    Clear Filters
                  </Button>
                )}
                <Button onClick={() => handleOpenDialog()}>
                  <Plus size={18} className="mr-2" />
                  Add Your First Product
                </Button>
              </div>
            </div>
          ) : (
            <div
              className={`overflow-x-auto transition-opacity ${
                loading ? "opacity-60 pointer-events-none" : ""
              }`}
            >
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border">
                    <th className="text-left py-3 px-3 w-10">
                      <Checkbox
                        checked={
                          products.length > 0 &&
                          products.every((p) => selectedIds.includes(p.id))
                        }
                        onCheckedChange={(checked) => {
                          if (checked) {
                            setSelectedIds((prev) => [
                              ...new Set([
                                ...prev,
                                ...products.map((p) => p.id),
                              ]),
                            ]);
                          } else {
                            const pageIds = new Set(products.map((p) => p.id));
                            setSelectedIds((prev) =>
                              prev.filter((id) => !pageIds.has(id))
                            );
                          }
                        }}
                        aria-label="Select all on page"
                      />
                    </th>
                    <th className="text-left py-3 px-4 font-semibold">Image</th>
                    <th className="text-left py-3 px-4 font-semibold">
                      Item Code
                    </th>
                    <th className="text-left py-3 px-4 font-semibold">
                      Product Name
                    </th>
                    <th className="text-left py-3 px-4 font-semibold">Gaps</th>
                    <SortableTh label="Price" column="price" />
                    <SortableTh label="Stock" column="stockQuantity" />
                    <th className="text-left py-3 px-4 font-semibold">
                      Status
                    </th>
                    <SortableTh label="Created" column="createdAt" />
                    <SortableTh label="Updated" column="updatedAt" />
                    <th className="text-left py-3 px-4 font-semibold">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((product) => {
                    const effectiveStock = getEffectiveStockQuantity(product);
                    const catalogStatus = getCatalogStatus(product);
                    const storefrontUrl = buildStorefrontProductUrl(product);
                    return (
                      <tr
                        key={product.id}
                        className="border-b border-border hover:bg-accent/5 transition"
                      >
                        <td className="py-3 px-3">
                          <Checkbox
                            checked={selectedIds.includes(product.id)}
                            onCheckedChange={(checked) => {
                              setSelectedIds((prev) =>
                                checked
                                  ? [...prev, product.id]
                                  : prev.filter((id) => id !== product.id)
                              );
                            }}
                            aria-label={`Select ${product.itemCode}`}
                          />
                        </td>
                        <td className="py-3 px-4">
                          <div className="relative">
                            <img
                              src={
                                product.mainImage ||
                                product.secondaryImage ||
                                "/placeholder.svg"
                              }
                              alt={product.name || product.itemCode}
                              className="w-12 h-12 object-cover rounded"
                            />
                            {product.images.length > 0 && (
                              <span className="absolute -top-1 -right-1 bg-primary text-primary-foreground text-xs rounded-full w-5 h-5 flex items-center justify-center">
                                {product.images.length}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs">
                          {product.itemCode}
                        </td>
                        <td className="py-3 px-4 font-medium">
                          <div className="max-w-xs truncate">
                            {product.name}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <CompletenessDots product={product} />
                        </td>
                        <td className="py-3 px-4 font-semibold">
                          {product.price.toFixed(3)}
                        </td>
                        <td className="py-3 px-4">{effectiveStock}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`py-1 px-3 rounded-full text-xs font-medium ${CATALOG_STATUS_CLASS[catalogStatus]}`}
                          >
                            {CATALOG_STATUS_LABELS[catalogStatus]}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs text-muted-foreground whitespace-nowrap">
                          {new Date(product.createdAt).toLocaleDateString()}
                        </td>
                        <td className="py-3 px-4 text-xs text-muted-foreground whitespace-nowrap">
                          {new Date(product.updatedAt).toLocaleDateString()}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-1">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                router.push(`/dashboard/products/${product.id}`)
                              }
                            >
                              View Details
                            </Button>
                            <TooltipProvider delayDuration={200}>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <a
                                    href={storefrontUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    aria-label="Open on MotoGT store"
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-accent"
                                  >
                                    <ExternalLink size={16} />
                                  </a>
                                </TooltipTrigger>
                                <TooltipContent>
                                  Open on MotoGT store
                                </TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="sm">
                                  <MoreHorizontal size={16} />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem
                                  onClick={() =>
                                    router.push(
                                      `/dashboard/products/${product.id}`,
                                    )
                                  }
                                >
                                  View Details
                                </DropdownMenuItem>
                                <DropdownMenuItem asChild>
                                  <a
                                    href={storefrontUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                  >
                                    View on MotoGT
                                  </a>
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => handleOpenDialog(product)}
                                >
                                  Edit Product
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => setDeleteProduct(product)}
                                  className="text-destructive"
                                >
                                  Delete Product
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination */}
          <div className="flex items-center justify-between pt-4 border-t">
            <div className="flex items-center gap-2">
              <select
                className="px-3 py-1 border rounded bg-background text-sm"
                value={rowsPerPage}
                onChange={(e) => {
                  setRowsPerPage(Number(e.target.value));
                  setCurrentPage(1); // Reset to page 1 when changing rows per page
                }}
              >
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
              <span className="text-sm text-muted-foreground">
                Rows per page
              </span>
            </div>
            <div className="flex items-center gap-4">
              <span className="text-sm text-muted-foreground">
                Page {currentPage} of{" "}
                {Math.ceil(totalProducts / rowsPerPage) || 1} ({totalProducts}{" "}
                total products)
              </span>
              <div className="flex gap-1">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage(1)}
                  disabled={currentPage === 1 || loading}
                >
                  «
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
                  disabled={currentPage === 1 || loading}
                >
                  ‹
                </Button>
                {Array.from(
                  {
                    length: Math.min(5, Math.ceil(totalProducts / rowsPerPage)),
                  },
                  (_, i) => {
                    const totalPages = Math.ceil(totalProducts / rowsPerPage);
                    let pageNum;
                    if (totalPages <= 5) {
                      pageNum = i + 1;
                    } else if (currentPage <= 3) {
                      pageNum = i + 1;
                    } else if (currentPage >= totalPages - 2) {
                      pageNum = totalPages - 4 + i;
                    } else {
                      pageNum = currentPage - 2 + i;
                    }
                    return (
                      <Button
                        key={pageNum}
                        variant={
                          currentPage === pageNum ? "default" : "outline"
                        }
                        size="sm"
                        onClick={() => setCurrentPage(pageNum)}
                        disabled={loading}
                        className="min-w-[40px]"
                      >
                        {pageNum}
                      </Button>
                    );
                  },
                )}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setCurrentPage(
                      Math.min(
                        Math.ceil(totalProducts / rowsPerPage),
                        currentPage + 1,
                      ),
                    )
                  }
                  disabled={
                    currentPage === Math.ceil(totalProducts / rowsPerPage) ||
                    loading
                  }
                >
                  ›
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setCurrentPage(Math.ceil(totalProducts / rowsPerPage))
                  }
                  disabled={
                    currentPage === Math.ceil(totalProducts / rowsPerPage) ||
                    loading
                  }
                >
                  »
                </Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Add/Edit Product Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={handleCloseDialog}>
        <DialogContent className="sm:max-w-[700px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingProduct ? "Edit Product" : "Add New Product"}
            </DialogTitle>
            <DialogDescription>
              {editingProduct
                ? "Update product information"
                : "Enter the details for the new product"}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="productType">Product Type *</Label>
              <Select
                value={formData.productType || undefined}
                onValueChange={(value: string) => {
                  const selectedType = productTypes.find(
                    (pt) => pt.id === value,
                  );
                  const requiresCars = productTypeRequiresFitment(
                    selectedType?.code,
                  );

                  setFormData({
                    ...formData,
                    productType: value,
                    carMake: !requiresCars ? "" : formData.carMake,
                    carModel: !requiresCars ? "" : formData.carModel,
                    carYearFrom: !requiresCars ? "" : formData.carYearFrom,
                    carYearTo: !requiresCars ? "" : formData.carYearTo,
                  });
                  if (!requiresCars) {
                    setSelectedCarCompatibility([]);
                  }
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select product type" />
                </SelectTrigger>
                <SelectContent>
                  {productTypes
                    .filter((pt) => pt.isActive)
                    .sort((a, b) => a.sortOrder - b.sortOrder)
                    .map((type) => (
                      <SelectItem key={type.id} value={type.id}>
                        {type.translations?.find(
                          (t) => t.languageCode === selectedLanguage?.code,
                        )?.name || type.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {formRequiresFitment
                  ? "This product requires vehicle make, model, and year specifications."
                  : "This product does not require vehicle specifications."}
              </p>
            </div>

            {/* Car Compatibility Selection - vehicle-fitment types */}
            {formRequiresFitment &&
              !editingProduct && (
                <div className="space-y-3 border rounded-lg p-4 bg-accent/5">
                  <div>
                    <Label>Compatible Car *</Label>
                    <p className="text-xs text-muted-foreground mt-1">
                      Each product belongs to one make and model. Set the year
                      range for this vehicle (add trims after creating the
                      product).
                    </p>
                  </div>

                  {/* Selected Car Compatibility */}
                  {selectedCarCompatibility.length > 0 && (
                    <div className="space-y-2">
                      {selectedCarCompatibility.slice(0, 1).map((compat, index) => {
                        const car = availableCars.find(
                          (c) => c.id === compat.carId,
                        );
                        return (
                          <div
                            key={compat.carId}
                            className="flex items-center gap-2 p-3 bg-background border rounded-md"
                          >
                            <div className="flex-1">
                              <p className="text-sm font-medium">
                                {car?.brand} {car?.model}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <Input
                                type="number"
                                placeholder="From"
                                className="w-24 h-8 text-sm"
                                value={compat.yearFrom || ""}
                                onChange={(e) => {
                                  const newCompat = [
                                    ...selectedCarCompatibility,
                                  ];
                                  newCompat[index] = {
                                    ...newCompat[index],
                                    yearFrom: e.target.value
                                      ? parseInt(e.target.value)
                                      : undefined,
                                  };
                                  setSelectedCarCompatibility(newCompat);
                                }}
                              />
                              <span className="text-muted-foreground">-</span>
                              <Input
                                type="number"
                                placeholder="To"
                                className="w-24 h-8 text-sm"
                                value={
                                  compat.yearTo === null
                                    ? ""
                                    : compat.yearTo || ""
                                }
                                onChange={(e) => {
                                  const newCompat = [
                                    ...selectedCarCompatibility,
                                  ];
                                  newCompat[index] = {
                                    ...newCompat[index],
                                    yearTo: e.target.value
                                      ? parseInt(e.target.value)
                                      : null,
                                  };
                                  setSelectedCarCompatibility(newCompat);
                                }}
                              />
                            </div>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setSelectedCarCompatibility([]);
                              }}
                            >
                              <X size={16} />
                            </Button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Add / replace single car */}
                  {selectedCarCompatibility.length === 0 ? (
                    <div className="relative">
                      <DropdownMenu
                        open={carPickerOpen}
                        onOpenChange={(open) => {
                          setCarPickerOpen(open);
                          if (!open) setCarSearch("");
                        }}
                      >
                        <DropdownMenuTrigger asChild>
                          <Button
                            type="button"
                            variant="outline"
                            className="w-full justify-between font-normal"
                          >
                            <span className="truncate">
                              + Select compatible car
                            </span>
                            <ChevronDown
                              size={16}
                              className="opacity-60 shrink-0"
                            />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                          align="start"
                          className="w-[var(--radix-dropdown-menu-trigger-width)] min-w-[280px] p-0"
                        >
                          <div className="sticky top-0 z-10 border-b bg-popover p-2">
                            <div className="relative">
                              <Search
                                size={14}
                                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                              />
                              <Input
                                value={carSearch}
                                onChange={(e) => setCarSearch(e.target.value)}
                                onKeyDown={(e) => e.stopPropagation()}
                                placeholder="Search make or model…"
                                className="h-8 pl-8"
                                autoFocus
                              />
                            </div>
                          </div>
                          <div className="max-h-56 overflow-y-auto p-1">
                            {availableCars.length === 0 ? (
                              <p className="px-2 py-3 text-center text-sm text-muted-foreground">
                                No cars available
                              </p>
                            ) : filteredCompatibleCars.length === 0 ? (
                              <p className="px-2 py-3 text-center text-sm text-muted-foreground">
                                No cars match “{carSearch.trim()}”
                              </p>
                            ) : (
                              filteredCompatibleCars.map((car) => (
                                <button
                                  key={car.id}
                                  type="button"
                                  className="flex w-full items-center rounded-sm px-2 py-1.5 text-left text-sm outline-none hover:bg-accent"
                                  onClick={() => {
                                    setSelectedCarCompatibility([
                                      {
                                        carId: car.id,
                                        yearFrom: undefined,
                                        yearTo: undefined,
                                      },
                                    ]);
                                    setCarPickerOpen(false);
                                    setCarSearch("");
                                  }}
                                >
                                  {car.brand} {car.model}
                                </button>
                              ))
                            )}
                          </div>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  ) : null}

                  {selectedCarCompatibility.length === 0 && (
                    <p className="text-xs text-muted-foreground">
                      No car selected. Please select the compatible car for this
                      product.
                    </p>
                  )}
                </div>
              )}

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="itemCode">Item Code *</Label>
                <Input
                  id="itemCode"
                  placeholder="e.g., 600001"
                  value={formData.itemCode}
                  onChange={(e) =>
                    setFormData({ ...formData, itemCode: e.target.value })
                  }
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="sellingPrice">Selling Price (JOD) *</Label>
                <Input
                  id="sellingPrice"
                  type="number"
                  step="0.001"
                  placeholder="0.000"
                  value={formData.sellingPrice}
                  onChange={(e) =>
                    setFormData({ ...formData, sellingPrice: e.target.value })
                  }
                />
              </div>
            </div>

            {/* English Translation Section */}
            <div className="space-y-4 pt-4">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold">English Translation</h3>
                <Separator />
              </div>

              <div className="space-y-2">
                <Label htmlFor="name">Product Name (English) *</Label>
                <Input
                  id="name"
                  placeholder="e.g., 3 SERIES HEADLIGHT TRIM"
                  value={formData.name}
                  onChange={(e) =>
                    setFormData({ ...formData, name: e.target.value })
                  }
                  disabled={languages.length === 0}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="description">
                  Description & Features (English)
                </Label>
                <Textarea
                  id="description"
                  placeholder="Enter product description and features..."
                  value={formData.description}
                  onChange={(e) =>
                    setFormData({ ...formData, description: e.target.value })
                  }
                  rows={3}
                  disabled={languages.length === 0}
                />
              </div>
            </div>

            {/* Arabic Translation Section */}
            <div className="space-y-4 pt-4">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold">Arabic Translation</h3>
                <Separator />
              </div>

              <div className="space-y-2">
                <Label htmlFor="nameAr">Product Name (Arabic) *</Label>
                <Input
                  id="nameAr"
                  placeholder="مثال: تشذيب المصباح الأمامي للفئة 3"
                  value={formData.nameAr}
                  onChange={(e) =>
                    setFormData({ ...formData, nameAr: e.target.value })
                  }
                  disabled={languages.length === 0}
                  dir="rtl"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="descriptionAr">
                  Description & Features (Arabic)
                </Label>
                <Textarea
                  id="descriptionAr"
                  placeholder="أدخل وصف المنتج والميزات..."
                  value={formData.descriptionAr}
                  onChange={(e) =>
                    setFormData({ ...formData, descriptionAr: e.target.value })
                  }
                  rows={3}
                  disabled={languages.length === 0}
                  dir="rtl"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label htmlFor="quantity">Quantity {!hasVariants && "*"}</Label>
                <Input
                  id="quantity"
                  type="number"
                  placeholder="0"
                  value={formData.quantity}
                  onChange={(e) =>
                    setFormData({ ...formData, quantity: e.target.value })
                  }
                  disabled={hasVariants || isComingSoon}
                />
                {!hasVariants && (
                  <div className="flex items-center space-x-2 pt-1">
                    <Checkbox
                      id="coming-soon"
                      checked={isComingSoon}
                      onCheckedChange={(checked) => {
                        const isChecked = checked === true;
                        setIsComingSoon(isChecked);
                        setFormData((prev) => ({
                          ...prev,
                          quantity: isChecked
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
                {hasVariants && (
                  <p className="text-xs text-muted-foreground">
                    Stock managed per variant — total: {sumVariantStock(variants)}
                  </p>
                )}
                {isComingSoon && !hasVariants && (
                  <p className="text-xs text-muted-foreground">
                    Quantity set automatically for coming soon products
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="brand">Brand</Label>
                <Input
                  id="brand"
                  placeholder="e.g., BMW"
                  value={formData.brand}
                  onChange={(e) =>
                    setFormData({ ...formData, brand: e.target.value })
                  }
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="size">Size</Label>
                <Input
                  id="size"
                  placeholder="e.g., M, L, XL"
                  value={formData.size}
                  onChange={(e) =>
                    setFormData({ ...formData, size: e.target.value })
                  }
                  disabled={hasVariants}
                />
                {hasVariants && (
                  <p className="text-xs text-muted-foreground">
                    Size managed per variant
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="material">Material</Label>
                <Input
                  id="material"
                  placeholder="e.g., ABS PLASTIC"
                  value={formData.material}
                  onChange={(e) =>
                    setFormData({ ...formData, material: e.target.value })
                  }
                />
                <p className="text-xs text-muted-foreground">
                  Applies to all variants
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="color">Color/Design</Label>
                <Input
                  id="color"
                  placeholder="e.g., Carbon Fiber"
                  value={formData.color}
                  onChange={(e) =>
                    setFormData({ ...formData, color: e.target.value })
                  }
                  disabled={hasVariants}
                />
                {hasVariants ? (
                  <p className="text-xs text-muted-foreground">
                    Color managed per variant
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Single color for product
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="category">Category *</Label>
                <Select
                  value={formData.category}
                  onValueChange={(value) =>
                    setFormData({
                      ...formData,
                      category: value,
                      subCategory: "",
                    })
                  }
                  disabled={!formData.productType}
                >
                  <SelectTrigger>
                    <SelectValue
                      placeholder={
                        !formData.productType
                          ? "Select product type first"
                          : "Select category"
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {modalCategories.map((category) => (
                      <SelectItem key={category.id} value={category.id}>
                        {category.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {!formData.productType && (
                  <p className="text-xs text-muted-foreground">
                    Please select a product type first
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="subCategory">Sub Category</Label>
                <Select
                  value={formData.subCategory || undefined}
                  onValueChange={(value) =>
                    setFormData({
                      ...formData,
                      subCategory: value === "none" ? "" : value,
                    })
                  }
                  disabled={!formData.category || subcategories.length === 0}
                >
                  <SelectTrigger>
                    <SelectValue
                      placeholder={
                        !formData.category
                          ? "Select category first"
                          : "Select subcategory (optional)"
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    {subcategories.map((subcategory) => (
                      <SelectItem key={subcategory.id} value={subcategory.id}>
                        {subcategory.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Variants Section */}
            <div className="space-y-4 pt-4 border-t">
              <div className="flex items-center justify-between">
                <div className="space-y-1">
                  <Label className="text-base">Product Variants</Label>
                  <p className="text-sm text-muted-foreground">
                    Enable variants for products with multiple sizes/colors
                  </p>
                </div>
                <div className="flex items-center space-x-2">
                  <Switch
                    checked={hasVariants}
                    onCheckedChange={(checked) => {
                      setHasVariants(checked);
                      if (checked) {
                        setIsComingSoon(false);
                        setFormData((prev) => ({ ...prev, quantity: "" }));
                      } else {
                        setVariants([]);
                      }
                    }}
                  />
                  <Label>Has Variants</Label>
                </div>
              </div>

              {hasVariants && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-sm text-muted-foreground">
                      {variants.length} variant(s) configured
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => handleOpenVariantDialog()}
                    >
                      <Plus className="h-4 w-4 mr-1" />
                      Add Variant
                    </Button>
                  </div>

                  {variants.length > 0 && (
                    <div className="border rounded-lg">
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead className="bg-muted">
                            <tr>
                              <th className="text-left p-2 font-medium">SKU</th>
                              <th className="text-left p-2 font-medium">
                                Size
                              </th>
                              <th className="text-left p-2 font-medium">
                                Color
                              </th>
                              <th className="text-left p-2 font-medium">
                                Price Adjustment
                              </th>
                              <th className="text-left p-2 font-medium">
                                Stock
                              </th>
                              <th className="text-left p-2 font-medium">
                                Status
                              </th>
                              <th className="text-left p-2 font-medium">
                                Actions
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {variants.map((variant) => (
                              <tr key={variant.id} className="border-t">
                                <td className="p-2 font-mono text-xs">
                                  {variant.sku || "Auto-generated"}
                                </td>
                                <td className="p-2">{variant.size || "-"}</td>
                                <td className="p-2">{variant.color || "-"}</td>
                                <td className="p-2">
                                  {variant.priceAdjustment >= 0 ? "+" : ""}
                                  {variant.priceAdjustment.toFixed(3)} JOD
                                </td>
                                <td className="p-2">{variant.stockQuantity}</td>
                                <td className="p-2">
                                  <Badge
                                    variant={
                                      variant.isActive ? "default" : "secondary"
                                    }
                                  >
                                    {variant.isActive ? "Active" : "Inactive"}
                                  </Badge>
                                </td>
                                <td className="p-2">
                                  <div className="flex gap-1">
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      onClick={() =>
                                        handleOpenVariantDialog(variant)
                                      }
                                    >
                                      <Edit className="h-3 w-3" />
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      onClick={() =>
                                        setPendingVariantDeleteId(variant.id)
                                      }
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </Button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {!hasVariants && (
                <p className="text-sm text-muted-foreground">
                  Single size/color product. Use brand, size, color, and
                  material fields above.
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label>Product Images *</Label>
              <div className="space-y-3">
                <div className="border-2 border-dashed border-border rounded-lg p-4">
                  <div className="text-center">
                    <Upload className="mx-auto h-8 w-8 text-muted-foreground mb-2" />
                    <p className="text-sm text-muted-foreground mb-2">
                      Upload multiple product images
                    </p>
                    <Input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={handleImageUpload}
                      className="cursor-pointer"
                    />
                  </div>
                </div>

                {uploadedImages.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-sm font-medium">
                      Uploaded Images ({uploadedImages.length})
                    </p>
                    <div className="grid grid-cols-4 gap-3">
                      {uploadedImages.map((image) => (
                        <div
                          key={image.id}
                          className="relative group border-2 rounded-lg overflow-hidden"
                          style={{
                            borderColor: image.isPrimary
                              ? "hsl(var(--primary))"
                              : "transparent",
                          }}
                        >
                          <img
                            src={image.url || "/placeholder.svg"}
                            alt="Product"
                            className="w-full h-32 object-cover"
                          />

                          <div className="absolute top-1 left-1 flex gap-1">
                            {image.isPrimary && (
                              <span className="bg-primary text-primary-foreground text-xs px-2 py-0.5 rounded">
                                Primary
                              </span>
                            )}
                            {image.isSecondary && (
                              <span className="bg-blue-600 text-white text-xs px-2 py-0.5 rounded">
                                Secondary
                              </span>
                            )}
                          </div>

                          <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition flex items-center justify-center gap-2">
                            {!image.isPrimary && (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => handleSetPrimary(image.id)}
                                title="Set as Primary"
                              >
                                <Star size={14} />
                              </Button>
                            )}
                            <Button
                              variant={
                                image.isSecondary ? "default" : "secondary"
                              }
                              size="sm"
                              onClick={() => handleToggleSecondary(image.id)}
                              title={
                                image.isSecondary
                                  ? "Remove Secondary"
                                  : "Set as Secondary"
                              }
                            >
                              2nd
                            </Button>
                            <Button
                              variant="destructive"
                              size="sm"
                              onClick={() => setPendingImageRemoveId(image.id)}
                              title="Remove Image"
                            >
                              <X size={14} />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Click on an image to set it as Primary or Secondary. The
                      primary image appears first in product listings.
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Car Compatibility Section - existing vehicle-fitment products */}
            {editingProduct && formRequiresFitment && (
              <div className="space-y-4 border-t border-primary/20 pt-4 mt-6 bg-primary/5 p-4 rounded-lg">
                <div className="flex items-center justify-between">
                  <div>
                    <Label className="text-lg font-semibold flex items-center gap-2">
                      Car Compatibility
                    </Label>
                    <p className="text-xs text-muted-foreground mt-1">
                      One vehicle per product — manage trims and year ranges
                    </p>
                  </div>
                  <Button
                    type="button"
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

                {compatibilities.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No vehicle linked yet. Click &quot;Manage Trims&quot; to
                    assign one make and model, then add trims.
                  </p>
                ) : (
                  <div className="space-y-3 max-h-60 overflow-y-auto">
                    {(() => {
                      const groups: {
                        carId: string;
                        carBrand: string;
                        carModel: string;
                        rows: ProductCarCompatibility[];
                      }[] = [];
                      for (const compat of compatibilities) {
                        const existing = groups.find(
                          (g) => g.carId === compat.carId,
                        );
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
                      }
                      return groups.map((group) => (
                        <div
                          key={group.carId}
                          className="rounded-lg border bg-background/50 p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <p className="font-medium">
                                {group.carBrand} {group.carModel}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {group.rows.length} trim
                                {group.rows.length === 1 ? "" : "s"}
                              </p>
                            </div>
                            <Button
                              type="button"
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
                          <ul className="space-y-1 text-sm text-muted-foreground">
                            {group.rows.map((compat) => (
                              <li key={compat.id} className="flex flex-wrap gap-x-2">
                                <span>{compat.trim || "All trims"}</span>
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
                      ));
                    })()}
                  </div>
                )}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={handleCloseDialog}>
              Cancel
            </Button>
            <Button
              onClick={handleSaveProduct}
              disabled={languages.length === 0}
            >
              {editingProduct ? "Update Product" : "Add Product"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {editingProduct ? (
        <ProductCarTrimsManager
          open={showCompatibilityDialog}
          onOpenChange={(open) => {
            setShowCompatibilityDialog(open);
            if (!open) setManagerInitialCar(null);
          }}
          productId={editingProduct.id}
          availableCars={availableCars}
          initialCarId={managerInitialCar?.carId}
          initialBrand={managerInitialCar?.brand}
          initialModel={managerInitialCar?.model}
          onSaved={async () => {
            await loadCompatibilities(editingProduct.id);
          }}
        />
      ) : null}

      {/* Variant Dialog */}
      <Dialog open={isVariantDialogOpen} onOpenChange={setIsVariantDialogOpen}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>
              {editingVariant ? "Edit Variant" : "Add Variant"}
            </DialogTitle>
            <DialogDescription>
              Configure a product variant with specific size, color, and stock
              details. SKU will be auto-generated.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="variant-size">Size</Label>
                <Input
                  id="variant-size"
                  placeholder="e.g., S, M, L, XL"
                  value={variantFormData.size}
                  onChange={(e) =>
                    setVariantFormData({
                      ...variantFormData,
                      size: e.target.value,
                    })
                  }
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="variant-color">Color</Label>
                <Input
                  id="variant-color"
                  placeholder="e.g., Red, Blue"
                  value={variantFormData.color}
                  onChange={(e) =>
                    setVariantFormData({
                      ...variantFormData,
                      color: e.target.value,
                    })
                  }
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="variant-price-adjustment">
                  Price Adjustment (JOD)
                </Label>
                <Input
                  id="variant-price-adjustment"
                  type="number"
                  step="0.001"
                  placeholder="0.000"
                  value={variantFormData.priceAdjustment}
                  onChange={(e) =>
                    setVariantFormData({
                      ...variantFormData,
                      priceAdjustment: e.target.value,
                    })
                  }
                />
                <p className="text-xs text-muted-foreground">
                  Amount to add/subtract from base price
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="variant-stock">Stock Quantity *</Label>
                <Input
                  id="variant-stock"
                  type="number"
                  placeholder="0"
                  value={variantFormData.stockQuantity}
                  onChange={(e) =>
                    setVariantFormData({
                      ...variantFormData,
                      stockQuantity: e.target.value,
                    })
                  }
                />
              </div>
            </div>

            <div className="flex items-center space-x-2">
              <Switch
                id="variant-active"
                checked={variantFormData.isActive}
                onCheckedChange={(checked) =>
                  setVariantFormData({
                    ...variantFormData,
                    isActive: checked,
                  })
                }
              />
              <Label htmlFor="variant-active">Active</Label>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={handleCloseVariantDialog}>
              Cancel
            </Button>
            <Button onClick={handleSaveVariant}>
              {editingVariant ? "Update Variant" : "Add Variant"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bulk price / stock */}
      <Dialog open={isBulkDialogOpen} onOpenChange={setIsBulkDialogOpen}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>Bulk price / stock update</DialogTitle>
            <DialogDescription>
              Apply values to {selectedIds.length} selected product
              {selectedIds.length === 1 ? "" : "s"}. Leave a field blank to skip
              it.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="bulk-price">Price</Label>
              <Input
                id="bulk-price"
                type="number"
                min={0}
                step="0.001"
                placeholder="Leave blank to keep"
                value={bulkPrice}
                onChange={(e) => setBulkPrice(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="bulk-stock">Stock</Label>
              <Input
                id="bulk-stock"
                type="number"
                min={0}
                step="1"
                placeholder="Leave blank to keep"
                value={bulkStock}
                onChange={(e) => setBulkStock(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setIsBulkDialogOpen(false)}
              disabled={bulkSaving}
            >
              Cancel
            </Button>
            <Button onClick={handleBulkUpdate} disabled={bulkSaving}>
              {bulkSaving ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Updating…
                </>
              ) : (
                "Apply updates"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Import Dialog */}
      <Dialog open={isImportDialogOpen} onOpenChange={handleCloseImportDialog}>
        <DialogContent className="sm:max-w-[820px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Import Products</DialogTitle>
            <DialogDescription>
              Upload a CSV, review the validation preview, then commit only
              when errors are clear.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>CSV File</Label>
              <div className="border-2 border-dashed border-border rounded-lg p-6">
                <div className="text-center">
                  <Upload className="mx-auto h-10 w-10 text-muted-foreground mb-3" />
                  <p className="text-sm text-muted-foreground mb-3">
                    {importFile
                      ? importFile.name
                      : "Select a CSV file to import"}
                  </p>
                  <Input
                    ref={importFileInputRef}
                    type="file"
                    accept=".csv"
                    onChange={handleImportFile}
                    className="cursor-pointer"
                  />
                </div>
              </div>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={handleDownloadTemplate}
              className="w-full"
            >
              <Download size={16} className="mr-2" />
              Download CSV Template
            </Button>

            {importPreview && (
              <div className="space-y-2 rounded-lg border border-border p-3">
                <div className="flex flex-wrap gap-3 text-xs">
                  <span>
                    Rows: {importPreview.length}
                  </span>
                  <span className="text-green-400">
                    Valid: {importPreview.filter((r) => r.valid).length}
                  </span>
                  <span className="text-red-400">
                    Errors: {importPreview.filter((r) => !r.valid).length}
                  </span>
                  <span>
                    Create:{" "}
                    {importPreview.filter((r) => r.action === "create").length}
                  </span>
                  <span>
                    Update:{" "}
                    {importPreview.filter((r) => r.action === "update").length}
                  </span>
                </div>
                <div className="max-h-56 overflow-auto border rounded">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/50 sticky top-0">
                      <tr>
                        <th className="text-left p-2">Row</th>
                        <th className="text-left p-2">Action</th>
                        <th className="text-left p-2">Item</th>
                        <th className="text-left p-2">Name</th>
                        <th className="text-left p-2">Issues</th>
                      </tr>
                    </thead>
                    <tbody>
                      {importPreview.map((row) => (
                        <tr
                          key={row.rowNumber}
                          className={
                            row.valid
                              ? "border-t border-border"
                              : "border-t border-border bg-red-950/20"
                          }
                        >
                          <td className="p-2">{row.rowNumber}</td>
                          <td className="p-2 capitalize">{row.action}</td>
                          <td className="p-2 font-mono">{row.itemCode}</td>
                          <td className="p-2 max-w-[140px] truncate">
                            {row.name}
                          </td>
                          <td className="p-2 text-muted-foreground">
                            {row.errors.join("; ") || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {importResults && (
              <div className="rounded-lg border border-border p-4 space-y-1 text-sm">
                <h4 className="font-semibold mb-2">Import Results</h4>
                <p className="text-green-400">
                  ✓ Successfully imported: {importResults.success} products
                </p>
                {importResults.failed > 0 && (
                  <>
                    <p className="text-red-400">
                      ✗ Failed / skipped: {importResults.failed}
                    </p>
                    <div className="max-h-32 overflow-y-auto space-y-1">
                      {importResults.errors.map((error, idx) => (
                        <p key={idx} className="text-xs text-muted-foreground">
                          • {error}
                        </p>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={handleCloseImportDialog}>
              {importResults ? "Close" : "Cancel"}
            </Button>
            {!importResults && (
              <Button
                onClick={handleImportProducts}
                disabled={
                  !importPreview ||
                  importCommitting ||
                  importPreview.every((r) => !r.valid)
                }
              >
                {importCommitting ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Committing…
                  </>
                ) : (
                  `Commit ${importPreview?.filter((r) => r.valid && r.action === "create").length || 0} creates`
                )}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <ConfirmDeleteDialog
        open={!!deleteProduct}
        onOpenChange={(open) => {
          if (!open) setDeleteProduct(null);
        }}
        title="Delete product?"
        description={`Are you sure you want to delete "${deleteProduct?.name}"? This action cannot be undone.`}
        onConfirm={async () => {
          await handleDeleteProduct();
          setDeleteProduct(null);
        }}
      />

      <ConfirmDeleteDialog
        open={!!pendingVariantDeleteId}
        onOpenChange={(open) => {
          if (!open) setPendingVariantDeleteId(null);
        }}
        title="Remove variant?"
        description="Remove this variant from the product form? You still need to save the product for this to take effect."
        confirmLabel="Remove"
        onConfirm={() => {
          if (pendingVariantDeleteId) {
            handleDeleteVariant(pendingVariantDeleteId);
          }
          setPendingVariantDeleteId(null);
        }}
      />

      <ConfirmDeleteDialog
        open={!!pendingImageRemoveId}
        onOpenChange={(open) => {
          if (!open) setPendingImageRemoveId(null);
        }}
        title="Remove image?"
        description="Remove this image from the product form? You still need to save the product for this to take effect."
        confirmLabel="Remove"
        onConfirm={() => {
          if (pendingImageRemoveId) {
            handleRemoveImage(pendingImageRemoveId);
          }
          setPendingImageRemoveId(null);
        }}
      />
    </div>
  );
}
