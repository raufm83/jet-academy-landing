"use client";
import { useState, useCallback, useEffect, useRef } from "react";
import {
  Button,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Pagination,
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
  Tooltip,
  useDisclosure,
  Input,
  Select,
  SelectItem,
} from "@nextui-org/react";
import { motion } from "framer-motion";
import { useRouter } from "next/navigation";
import { MdAdd, MdDelete, MdEdit } from "react-icons/md";
import { toast } from "sonner";
import { useSession } from "next-auth/react";
import { Role } from "@/types/enums";
import api from "@/utils/api/axios";

interface GlossaryTerm {
  id: string;
  term: {
    az: string;
    en: string;
  };
  definition: {
    az: string;
    en: string;
  };
  slug: {
    az: string;
    en: string;
  };
  categoryId?: string;
  authorId?: string;
  published: boolean;
  relatedTerms: string[];
  createdAt: string;
  updatedAt: string;
  category?: {
    name: {
      az: string;
      en: string;
    };
  };
}

interface GlossaryResponse {
  items: GlossaryTerm[];
  meta: {
    total: number;
    page: number;
    limit: number;
  };
}

export default function GlossaryDashboardPage() {
  const router = useRouter();
  const { data: session } = useSession();
  const [terms, setTerms] = useState<GlossaryTerm[]>([]);
  const [totalTerms, setTotalTerms] = useState(0);
  const [page, setPage] = useState(1);
  const [rowsPerPage] = useState(10);
  const [loading, setLoading] = useState(true);
  const [includeUnpublished] = useState(true);
  const [selectedTerm, setSelectedTerm] = useState<GlossaryTerm | null>(null);
  const [togglingPublishedId, setTogglingPublishedId] = useState<string | null>(
    null
  );
  const { isOpen, onOpen, onClose } = useDisclosure();

  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [categories, setCategories] = useState<{id: string, name: {az: string}}[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>("all");

  const latestRequest = useRef(0);

  const fetchCategories = useCallback(async () => {
    try {
      const { data } = await api.get("/glossary-categories");
      setCategories(Array.isArray(data) ? data : (data.items || []));
    } catch (error) {
      console.error("Kateqoriyaları yükləmə xətası:", error);
    }
  }, []);

  const fetchTerms = useCallback(async () => {
    const request = ++latestRequest.current;
    try {
      setLoading(true);
      const { data } = await api.get<GlossaryResponse>("/glossary", { params: {
        page, limit: rowsPerPage, includeUnpublished, search: debouncedSearch,
        categoryId: selectedCategory === "all" ? undefined : selectedCategory,
      } });
      if (request !== latestRequest.current) return;
      const lastPage = Math.max(1, Math.ceil(data.meta.total / rowsPerPage));
      if (page > lastPage) { setPage(lastPage); return; }
      setTerms(data.items);
      setTotalTerms(data.meta.total);
    } catch (error) {
      if (request !== latestRequest.current) return;
      toast.error("Terminlər yüklənə bilmədi");
      console.error("Terminləri yükləmə xətası:", error);
    } finally {
      if (request === latestRequest.current) setLoading(false);
    }
  }, [page, rowsPerPage, includeUnpublished, debouncedSearch, selectedCategory]);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setPage(1); // Reset page on new search
    }, 500);
    return () => clearTimeout(handler);
  }, [searchQuery]);

  useEffect(() => {
    fetchTerms();
  }, [fetchTerms]);

  const handleDelete = (term: GlossaryTerm) => {
    setSelectedTerm(term);
    onOpen();
  };

  const togglePublished = async (term: GlossaryTerm) => {
    const next = !term.published;
    setTogglingPublishedId(term.id);
    try {
      await api.patch(`/glossary/${term.id}`, { published: next });
      setTerms((prev) =>
        prev.map((t) => (t.id === term.id ? { ...t, published: next } : t))
      );
      toast.success(
        next ? "Termin dərc olundu" : "Termin deaktiv edildi (saytda gizlidir)"
      );
    } catch (error: unknown) {
      console.error("Published dəyişmə xətası:", error);
      const message =
        error &&
        typeof error === "object" &&
        "response" in error &&
        (error as { response?: { data?: { message?: string } } }).response?.data
          ?.message;
      toast.error(message ? String(message) : "Status yenilənə bilmədi");
    } finally {
      setTogglingPublishedId(null);
    }
  };

  const confirmDelete = async () => {
    if (!selectedTerm) return;

    try {
      await api.delete(`/glossary/${selectedTerm.id}`);
      toast.success("Termin uğurla silindi");
      fetchTerms();
    } catch (error: any) {
      console.error("Termini silmə xətası:", error);
      toast.error(
        error.response?.data?.message || "Termini silmək mümkün olmadı"
      );
    } finally {
      onClose();
      setSelectedTerm(null);
    }
  };

  const columns = [
    { name: "TERMİN", uid: "term" },
    { name: "TƏRİF", uid: "definition" },
    { name: "KATEQORİYA", uid: "category" },
    { name: "STATUS", uid: "status" },
    { name: "YARADILMA TARİXİ", uid: "createdAt" },
    { name: "ƏMƏLİYYATLAR", uid: "actions" },
  ];

  const renderCell = (term: GlossaryTerm, columnKey: string) => {
    switch (columnKey) {
      case "term":
        return (
          <div className="flex flex-col">
            <p className="text-bold text-small">{term.term.az}</p>
            <p className="text-tiny text-default-400">{term.term.en}</p>
          </div>
        );
      case "definition":
        return (
          <p className="text-small">
            {term.definition.az.length > 100
              ? `${term.definition.az
                  .substring(0, 100)
                  .replace(/<[^>]*>/g, "")}...`
              : term.definition.az.replace(/<[^>]*>/g, "")}
          </p>
        );
      case "category":
        return term.category ? (
          <div className="flex flex-col">
            <p className="text-small">{term.category.name.az}</p>
            <p className="text-tiny text-default-400">
              {term.category.name.en}
            </p>
          </div>
        ) : (
          <p className="text-small text-default-400">Kateqoriyasız</p>
        );
      case "status":
        return (
          <div className="flex justify-center">
            <Tooltip
              content={
                term.published
                  ? "Kliklə deaktiv et — termin saytda görünməyəcək"
                  : "Kliklə dərc et — termin saytda görünəcək"
              }
            >
              <Button
                size="sm"
                radius="full"
                variant="flat"
                className={
                  term.published
                    ? "min-w-[130px] bg-success-100 text-success-700 font-medium hover:bg-success-200"
                    : "min-w-[130px] bg-default-200 text-default-600 font-medium hover:bg-default-300"
                }
                isLoading={togglingPublishedId === term.id}
                onPress={() => togglePublished(term)}
              >
                {term.published ? "Dərc edilmiş" : "Deaktiv"}
              </Button>
            </Tooltip>
          </div>
        );
      case "createdAt":
        return (
          <div className="flex flex-col">
            <p className="text-bold text-small">
              {new Date(term.createdAt).toLocaleDateString("az-AZ")}
            </p>
            <p className="text-bold text-tiny text-default-400">
              {new Date(term.createdAt).toLocaleTimeString("az-AZ")}
            </p>
          </div>
        );
      case "actions": {
        const user = session?.user;
        const isOwner = Boolean(user?.id && user.id === term.authorId);
        const canDelete = user?.role === Role.ADMIN || isOwner;
        return (
          <div className="flex items-center justify-center gap-2">
            <Tooltip content="Düzəliş et">
              <Button
                isIconOnly
                variant="light"
                size="sm"
                onPress={() =>
                  router.push(`/dashboard/glossary/edit/${term.id}`)
                }
              >
                <MdEdit className="text-default-400" size={20} />
              </Button>
            </Tooltip>
            {canDelete && (
              <Tooltip content="Sil" color="danger">
                <Button
                  isIconOnly
                  variant="light"
                  size="sm"
                  onPress={() => handleDelete(term)}
                >
                  <MdDelete className="text-danger" size={20} />
                </Button>
              </Tooltip>
            )}
          </div>
        );
      }
      default:
        return null;
    }
  };

  return (
    <div className="p-6 w-full">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
      >
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
          <div>
            <h1 className="text-2xl font-bold">Glossariy</h1>
            <p className="text-gray-500">Terminləri idarə edin</p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
            <Input
              isClearable
              className="w-full sm:max-w-[300px]"
              placeholder="Termin adına görə axtar..."
              value={searchQuery}
              onValueChange={setSearchQuery}
            />
            <Select
              className="w-full sm:max-w-[200px]"
              placeholder="Bütün kateqoriyalar"
              selectedKeys={[selectedCategory]}
              onChange={(e) => {
                setSelectedCategory(e.target.value || "all");
                setPage(1);
              }}
              items={[
                { id: "all", name: { az: "Bütün kateqoriyalar" } },
                ...categories,
              ]}
            >
              {(cat) => (
                <SelectItem key={cat.id} value={cat.id}>
                  {cat.name.az}
                </SelectItem>
              )}
            </Select>
            <div className="flex gap-3">
              <Button
                color="warning"
                variant="flat"
                onPress={() => router.push("/dashboard/glossary/categories")}
              >
                Kateqoriyalar
              </Button>
              <Button
                color="primary"
                className="bg-jsyellow text-white"
                startContent={<MdAdd size={24} />}
                onPress={() => router.push("/dashboard/glossary/create")}
              >
                Yeni Termin
              </Button>
            </div>
          </div>
        </div>

        <Table
          aria-label="Terminlər cədvəli"
          bottomContent={
            <div className="flex w-full justify-center">
              <Pagination
                isCompact
                showControls
                showShadow
                color="warning"
                page={page}
                total={Math.ceil(totalTerms / rowsPerPage)}
                onChange={(page) => setPage(page)}
              />
            </div>
          }
        >
          <TableHeader columns={columns}>
            {(column) => (
              <TableColumn
                key={column.uid}
                align={
                  column.uid === "status" || column.uid === "actions"
                    ? "center"
                    : "start"
                }
              >
                {column.name}
              </TableColumn>
            )}
          </TableHeader>
          <TableBody
            items={terms}
            loadingContent={<div>Yüklənir...</div>}
            loadingState={loading ? "loading" : "idle"}
            emptyContent={"Heç bir termin tapılmadı"}
          >
            {(term) => (
              <TableRow key={term.id}>
                {columns.map((column) => (
                  <TableCell key={column.uid}>
                    {renderCell(term, column.uid)}
                  </TableCell>
                ))}
              </TableRow>
            )}
          </TableBody>
        </Table>

        <Modal isOpen={isOpen} onClose={onClose}>
          <ModalContent>
            {(closeModal) => (
              <>
                <ModalHeader>Termini Sil</ModalHeader>
                <ModalBody>
                  <p>
                    &quot;{selectedTerm?.term.az}&quot; terminini silmək
                    istədiyinizə əminsiniz?
                  </p>
                  <p className="text-sm text-gray-500">
                    Bu əməliyyat geri qaytarıla bilməz.
                  </p>
                </ModalBody>
                <ModalFooter>
                  <Button variant="light" onPress={closeModal}>
                    Ləğv et
                  </Button>
                  <Button color="danger" onPress={confirmDelete}>
                    Sil
                  </Button>
                </ModalFooter>
              </>
            )}
          </ModalContent>
        </Modal>
      </motion.div>
    </div>
  );
}
