"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import api from "@/lib/api";
import { Balai } from "@/types";

interface Role {
  id: string;
  code: string;
  name: string;
  baseRole?: string | null;
  /** Kegiatan yang ditangani role ini; null = lintas kegiatan. */
  kegiatan?: { id: string; code: string; name: string } | null;
}

interface UserData {
  id: string;
  username: string;
  name: string;
  email?: string;
  nip?: string;
  phone?: string;
  status: string;
  role?: { code: string; name: string };
  balai?: { id: number; name: string; kegiatanId?: string | null };
  satker?: { id: string; name: string } | null;
}

const createSchema = z.object({
  username: z.string().min(3, "Username minimal 3 karakter"),
  password: z.string().min(6, "Password minimal 6 karakter"),
  name: z.string().min(1, "Nama wajib diisi"),
  email: z.string().email("Email tidak valid").optional().or(z.literal("")),
  nip: z.string().optional(),
  phone: z.string().optional(),
  roleCode: z.string().min(1, "Role wajib dipilih"),
  balaiId: z.number().nullable().optional(),
  satkerId: z.string().nullable().optional(),
});

const editSchema = z.object({
  name: z.string().min(1, "Nama wajib diisi"),
  email: z.string().email("Email tidak valid").optional().or(z.literal("")),
  nip: z.string().optional(),
  phone: z.string().optional(),
  roleCode: z.string().min(1, "Role wajib dipilih"),
  balaiId: z.number().nullable().optional(),
  satkerId: z.string().nullable().optional(),
  password: z.string().min(6).optional().or(z.literal("")),
});

type CreateForm = z.infer<typeof createSchema>;
type EditForm = z.infer<typeof editSchema>;

interface Props {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  editData?: UserData | null;
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground whitespace-nowrap">
          {title}
        </p>
        <div className="flex-1 h-px bg-border" />
      </div>
      {children}
    </div>
  );
}

export function UserFormDialog({ open, onClose, onSuccess, editData }: Props) {
  const [roles, setRoles] = useState<Role[]>([]);
  const [balaiList, setBalaiList] = useState<Balai[]>([]);
  const [satkerList, setSatkerList] = useState<{ id: string; name: string }[]>([]);
  const [loadingMaster, setLoadingMaster] = useState(false);
  const isEdit = !!editData;

  const schema = isEdit ? editSchema : createSchema;

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<any>({
    resolver: zodResolver(schema),
    defaultValues: { email: "", nip: "", phone: "", password: "" },
  });

  useEffect(() => {
    if (!open) return;
    setLoadingMaster(true);
    Promise.all([
      api.get("/users").then(() => api.get("/master/balai")),
      api.get("/master/balai"),
    ])
      .then(([, b]) => {
        setBalaiList(b.data);
      })
      .catch(() => {});

    // Role diambil dari /master/roles, bukan lagi hardcode: daftarnya
    // bertambah tiap ada role per kegiatan (OPERATOR_7691, dst.) dan
    // cakupan kegiatannya perlu ikut ditampilkan saat memilih.
    api
      .get<Role[]>("/master/roles")
      .then((r) => setRoles(r.data))
      .catch(() => setRoles([]));

    setLoadingMaster(false);
  }, [open]);

  useEffect(() => {
    if (editData) {
      reset({
        name: editData.name,
        email: editData.email || "",
        nip: editData.nip || "",
        phone: editData.phone || "",
        roleCode: editData.role?.code || "",
        balaiId: editData.balai?.id ?? null,
        satkerId: editData.satker?.id ?? null,
        password: "",
      });
    } else {
      reset({ email: "", nip: "", phone: "", password: "" });
    }
  }, [editData, open]);

  // Pembina menangani semua balai di kegiatannya (dijaga juga di server).
  const pembina = roles.find((r) => r.code === watch("roleCode"))?.baseRole === "PEMBINA";
  const balaiDipilih = pembina ? null : watch("balaiId");
  useEffect(() => {
    if (!balaiDipilih) {
      setSatkerList([]);
      return;
    }
    api
      .get(`/master/satker?balaiId=${balaiDipilih}`)
      .then((r) => setSatkerList(r.data))
      .catch(() => setSatkerList([]));
  }, [balaiDipilih]);

  const onSubmit = async (data: any) => {
    try {
      const payload = { ...data };
      if (isEdit && !payload.password) delete payload.password;
      if (payload.email === "") delete payload.email;

      if (isEdit) {
        await api.patch(`/users/${editData!.id}`, payload);
        toast.success("Pengguna berhasil diperbarui");
      } else {
        await api.post("/users", payload);
        toast.success("Pengguna berhasil ditambahkan");
      }
      onSuccess();
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Terjadi kesalahan");
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent
        className="!max-w-2xl !w-[90vw] max-h-[88vh] flex flex-col p-0 gap-0 overflow-hidden"
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogHeader className="px-7 pt-6 pb-4 border-b shrink-0">
          <DialogTitle>
            {isEdit ? "Edit Pengguna" : "Tambah Pengguna Baru"}
          </DialogTitle>
          <p className="text-xs text-muted-foreground mt-0.5">
            {isEdit
              ? "Perbarui informasi pengguna"
              : "Isi informasi pengguna baru"}
          </p>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-7 py-6 space-y-6">
          {/* Akun */}
          <Section title="Informasi Akun">
            <div className="grid gap-4 sm:grid-cols-2">
              {!isEdit && (
                <div className="space-y-2">
                  <Label>
                    Username <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    className="h-10"
                    placeholder="username"
                    {...register("username")}
                  />
                  {errors.username && (
                    <p className="text-destructive text-xs">
                      {String(errors.username.message)}
                    </p>
                  )}
                </div>
              )}

              <div className={`space-y-2 ${isEdit ? "col-span-2" : ""}`}>
                <Label>
                  {isEdit ? "Password Baru" : "Password"}{" "}
                  {!isEdit && <span className="text-destructive">*</span>}
                </Label>
                <Input
                  type="password"
                  className="h-10"
                  placeholder={
                    isEdit
                      ? "Kosongkan jika tidak diubah"
                      : "Minimal 6 karakter"
                  }
                  {...register("password")}
                />
                {errors.password && (
                  <p className="text-destructive text-xs">
                    {String(errors.password.message)}
                  </p>
                )}
              </div>
            </div>
          </Section>

          {/* Profil */}
          <Section title="Profil">
            <div className="space-y-2">
              <Label>
                Nama Lengkap <span className="text-destructive">*</span>
              </Label>
              <Input
                className="h-10"
                placeholder="Nama lengkap"
                {...register("name")}
              />
              {errors.name && (
                <p className="text-destructive text-xs">
                  {String(errors.name.message)}
                </p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <Label>NIP</Label>
                <Input
                  className="h-10"
                  placeholder="NIP"
                  {...register("nip")}
                />
              </div>
              <div className="space-y-2">
                <Label>No. Telepon</Label>
                <Input
                  className="h-10"
                  placeholder="08xx"
                  {...register("phone")}
                />
              </div>
              <div className="space-y-2">
                <Label>Email</Label>
                <Input
                  type="email"
                  className="h-10"
                  placeholder="email@example.com"
                  {...register("email")}
                />
                {errors.email && (
                  <p className="text-destructive text-xs">
                    {String(errors.email.message)}
                  </p>
                )}
              </div>
            </div>
          </Section>

          {/* Role & Balai */}
          <Section title="Akses & Unit Kerja">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>
                  Role <span className="text-destructive">*</span>
                </Label>
                <Select
                  value={watch("roleCode")}
                  onValueChange={(v) => setValue("roleCode", v)}
                >
                  <SelectTrigger className="w-full h-10">
                    <SelectValue placeholder="Pilih role" />
                  </SelectTrigger>
                  <SelectContent>
                    {roles.map((r) => (
                      <SelectItem key={r.code} value={r.code}>
                        {r.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {errors.roleCode && (
                  <p className="text-destructive text-xs">
                    {String(errors.roleCode.message)}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="user-balai">Balai</Label>
                <Select
                  value={balaiDipilih?.toString() || "__none__"}
                  disabled={pembina}
                  onValueChange={(v) => {
                    setValue("balaiId", v === "__none__" ? null : Number(v));
                    setValue("satkerId", null);
                  }}
                >
                  <SelectTrigger id="user-balai" className="w-full h-10">
                    <SelectValue placeholder="Pilih balai" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">— Tidak ada (akun pusat) —</SelectItem>
                    {balaiList.map((b) => (
                      <SelectItem key={b.id} value={b.id.toString()}>
                        {b.shortName && (
                          <span className="font-medium">{b.shortName}</span>
                        )}
                        <span
                          className={
                            b.shortName
                              ? "text-muted-foreground ml-2"
                              : "font-medium"
                          }
                        >
                          {b.shortName ? `— ${b.name}` : b.name}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {pembina && (
                  <p className="text-xs text-muted-foreground">
                    Pembina menangani semua balai di kegiatannya, jadi balai dan satkernya tidak diisi.
                  </p>
                )}
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="user-satker">Satker</Label>
                <Select
                  value={(balaiDipilih && watch("satkerId")) || "__none__"}
                  disabled={!balaiDipilih}
                  onValueChange={(v) => setValue("satkerId", v === "__none__" ? null : v)}
                >
                  <SelectTrigger id="user-satker" className="w-full h-10">
                    <SelectValue placeholder="Pilih satker" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">
                      {balaiDipilih ? "— Tidak ada (akun Balai) —" : "— Tidak ada —"}
                    </SelectItem>
                    {satkerList.map((st) => (
                      <SelectItem key={st.id} value={st.id}>
                        {st.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {!!balaiDipilih && satkerList.length === 0 && (
                  <p className="text-xs text-muted-foreground">
                    Balai ini belum punya satker di Master Data.
                  </p>
                )}
              </div>
            </div>
          </Section>
        </div>

        <DialogFooter className="mx-0 mb-0 px-7 py-5 border-t shrink-0 bg-background">
          <Button type="button" variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button onClick={handleSubmit(onSubmit)} disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {isEdit ? "Simpan Perubahan" : "Tambah Pengguna"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
