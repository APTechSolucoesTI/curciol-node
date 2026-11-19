"use client";

import {
  Bell,
  ChevronDown,
  Ellipsis,
  LayoutGrid,
  ListChecks,
} from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
  AppShell,
  Avatar,
  AvatarFallback,
  Badge,
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
  Button,
  Calendar,
  Checkbox,
  Command,
  CommandInput,
  CommandItem,
  CommandList,
  ConfigurableTable,
  ConfirmDialog,
  DetailPanel,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  ErrorState,
  FilterPopover,
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  FormSection,
  Input,
  Label,
  LoadingState,
  NoPermissionState,
  PageContainer,
  PageHeader,
  Popover,
  PopoverContent,
  PopoverTrigger,
  RadioGroup,
  RadioGroupItem,
  ScrollArea,
  SearchInput,
  SectionHeader,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Separator,
  Skeleton,
  StatCard,
  StatusBadge,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  type ColunaDef,
  type TableQuery,
} from "../index";

const records = [
  { id: "001", pessoa: "Ana Silva", tipo: "Cliente" },
  { id: "002", pessoa: "Carlos Souza", tipo: "Parceiro" },
  { id: "003", pessoa: "Maria Lima", tipo: "Cliente" },
];

const columns: ColunaDef<(typeof records)[number]>[] = [
  {
    id: "id",
    accessorKey: "id",
    header: "Código",
    identificadora: true,
    cell: ({ getValue }) => (
      <span className="font-mono">{String(getValue())}</span>
    ),
  },
  { id: "pessoa", accessorKey: "pessoa", header: "Pessoa" },
  { id: "tipo", accessorKey: "tipo", header: "Tipo" },
];

export function DesignShowcase() {
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<string[]>([]);
  const [query, setQuery] = useState<TableQuery>({ page: 1, pageSize: 10 });
  const form = useForm({ defaultValues: { assunto: "" } });

  const results = records.filter(({ id, pessoa, tipo }) => {
    return (
      (filters.length === 0 || filters.includes(tipo)) &&
      (id + " " + pessoa)
        .toLocaleLowerCase("pt-BR")
        .includes(search.toLocaleLowerCase("pt-BR").trim())
    );
  });
  const { sort, dir } = query;
  if (sort === "id" || sort === "pessoa" || sort === "tipo") {
    results.sort(
      (a, b) =>
        a[sort].localeCompare(b[sort], "pt-BR", { numeric: true }) *
        (dir === "desc" ? -1 : 1),
    );
  }

  return (
    <AppShell
      currentPath="/_design"
      groups={[
        {
          rotulo: "Desenvolvimento",
          items: [
            { rotulo: "Início", href: "/", icone: <LayoutGrid /> },
            {
              rotulo: "Design System",
              href: "/_design",
              icone: <ListChecks />,
            },
          ],
        },
      ]}
      actions={
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Notificações"
              onClick={() => toast.info("Nenhuma notificação")}
            >
              <Bell />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Notificações</TooltipContent>
        </Tooltip>
      }
    >
      <PageContainer>
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink href="/">Início</BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>Design System</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
        <PageHeader
          title="Design System"
          actions={
            <Button onClick={() => toast.success("Componente ativo")}>
              Exibir notificação
            </Button>
          }
        />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <StatCard
            label="Registros de exemplo"
            value={records.length}
            icon={<ListChecks size={16} />}
          />
          <div className="flex flex-wrap content-start gap-2 rounded-lg border border-border bg-card p-4">
            <StatusBadge label="Novo" status="info" />
            <StatusBadge label="Em atendimento" status="progress" />
            <StatusBadge label="Pendente" status="warning" />
            <StatusBadge label="Concluído" status="success" />
            <StatusBadge label="Erro" status="destructive" />
            <Badge>Inativo</Badge>
          </div>
          <div className="flex items-center gap-2 rounded-lg border border-border bg-card p-4">
            <Avatar>
              <AvatarFallback>AS</AvatarFallback>
            </Avatar>
            <span>Ana Silva</span>
          </div>
        </div>
        <Tabs defaultValue="lista">
          <TabsList aria-label="Demonstrações">
            <TabsTrigger value="lista">Listagem</TabsTrigger>
            <TabsTrigger value="form">Formulário</TabsTrigger>
            <TabsTrigger value="acoes">Ações</TabsTrigger>
            <TabsTrigger value="estados">Estados</TabsTrigger>
          </TabsList>
          <TabsContent value="lista" className="space-y-3">
            <SectionHeader title="Pessoas" />
            <ConfigurableTable
              listKey="design-pessoas"
              columns={columns}
              data={{ ...query, itens: results, total: results.length }}
              getRowId={(record) => record.id}
              onChange={setQuery}
              empty={<EmptyState title="Nenhuma pessoa atende aos filtros" />}
              toolbar={
                <>
                  <SearchInput
                    label="Buscar código ou nome"
                    placeholder="Buscar código ou nome…"
                    onSearch={(value) => {
                      setSearch(value);
                      setQuery((current) => ({ ...current, page: 1 }));
                    }}
                  />
                  <FilterPopover
                    label="Tipo"
                    options={[
                      { label: "Cliente", value: "Cliente" },
                      { label: "Parceiro", value: "Parceiro" },
                    ]}
                    selected={filters}
                    onChange={(values) => {
                      setFilters(values);
                      setQuery((current) => ({ ...current, page: 1 }));
                    }}
                  />
                </>
              }
            />
          </TabsContent>
          <TabsContent value="form">
            <Form {...form}>
              <form
                onSubmit={form.handleSubmit(() =>
                  toast.success("Formulário enviado"),
                )}
              >
                <FormSection title="Dados do atendimento">
                  <FormField
                    control={form.control}
                    name="assunto"
                    rules={{ required: "Informe o assunto." }}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Assunto</FormLabel>
                        <FormControl aria-describedby="assunto-ajuda">
                          <Input {...field} />
                        </FormControl>
                        <FormDescription id="assunto-ajuda">
                          Use um título curto.
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <div className="grid gap-1.5">
                    <Label htmlFor="exemplo-data">Data</Label>
                    <Calendar id="exemplo-data" />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="exemplo-status">Status</Label>
                    <Select defaultValue="novo">
                      <SelectTrigger id="exemplo-status">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="novo">Novo</SelectItem>
                        <SelectItem value="pendente">Pendente</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="exemplo-observacoes">Observações</Label>
                    <Textarea id="exemplo-observacoes" />
                  </div>
                  <RadioGroup
                    defaultValue="interno"
                    aria-label="Tipo de atendimento"
                  >
                    <Label className="flex items-center gap-2">
                      <RadioGroupItem value="interno" />
                      Interno
                    </Label>
                    <Label className="flex items-center gap-2">
                      <RadioGroupItem value="externo" />
                      Externo
                    </Label>
                  </RadioGroup>
                  <div className="grid gap-2">
                    <Label className="flex items-center gap-2">
                      <Checkbox />
                      Exibir no painel
                    </Label>
                    <Label className="flex items-center gap-2">
                      <Switch />
                      Notificar responsável
                    </Label>
                  </div>
                  <Button type="submit" className="justify-self-start">
                    Salvar
                  </Button>
                </FormSection>
              </form>
            </Form>
          </TabsContent>
          <TabsContent value="acoes" className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Dialog>
                <DialogTrigger asChild>
                  <Button variant="outline">Diálogo</Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Detalhes do atendimento</DialogTitle>
                    <DialogDescription>
                      Atendimento de exemplo.
                    </DialogDescription>
                  </DialogHeader>
                </DialogContent>
              </Dialog>
              <DetailPanel
                title="Pessoa"
                description="Visualizar dados de Ana Silva"
                trigger={<Button variant="outline">Painel lateral</Button>}
              >
                <p>Cliente</p>
              </DetailPanel>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="outline">Alerta</Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogTitle>Arquivar atendimento?</AlertDialogTitle>
                  <AlertDialogDescription>
                    O atendimento ficará no histórico.
                  </AlertDialogDescription>
                  <div className="flex flex-wrap justify-end gap-2">
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction>Arquivar</AlertDialogAction>
                  </div>
                </AlertDialogContent>
              </AlertDialog>
              <ConfirmDialog
                destructive
                title="Excluir exemplo?"
                description="Esta ação não pode ser desfeita."
                confirmLabel="Excluir"
                trigger={<Button variant="destructive">Excluir</Button>}
                onConfirm={() => {
                  toast.success("Exemplo excluído");
                }}
              />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="icon" variant="ghost" aria-label="Mais ações">
                    <Ellipsis />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  <DropdownMenuItem
                    onSelect={() => toast.info("Abrir detalhes")}
                  >
                    Visualizar
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="secondary">
                    Contexto <ChevronDown />
                  </Button>
                </PopoverTrigger>
                <PopoverContent>Atendimento de exemplo</PopoverContent>
              </Popover>
            </div>
            <Separator />
            <ScrollArea className="h-32 max-w-md rounded-lg border border-border">
              <Command>
                <Label htmlFor="exemplo-comandos" className="sr-only">
                  Buscar comandos
                </Label>
                <CommandInput
                  id="exemplo-comandos"
                  placeholder="Buscar comandos…"
                />
                <CommandList>
                  {[
                    "Criar atendimento",
                    "Abrir agenda",
                    "Buscar pessoa",
                    "Gerar documento",
                  ].map((value) => (
                    <CommandItem
                      key={value}
                      value={value}
                      onSelect={(command) => toast.info(command)}
                    >
                      {value}
                    </CommandItem>
                  ))}
                </CommandList>
              </Command>
            </ScrollArea>
          </TabsContent>
          <TabsContent value="estados" className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-border bg-card">
              <LoadingState />
              <Skeleton className="mx-4 mb-4 h-6 w-1/2" />
            </div>
            <div className="rounded-lg border border-border bg-card">
              <EmptyState description="Os registros aparecerão nesta área." />
            </div>
            <div className="rounded-lg border border-border bg-card">
              <ErrorState
                onRetry={() => toast.info("Nova tentativa solicitada")}
              />
            </div>
            <div className="rounded-lg border border-border bg-card">
              <NoPermissionState />
            </div>
          </TabsContent>
        </Tabs>
      </PageContainer>
    </AppShell>
  );
}
