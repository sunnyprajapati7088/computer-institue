"use client";

import { STAMP_ORDER_FLOW, STAMP_ORDER_STATUSES, type AdminStampOrderDto, type Paginated, type StampOrderStatus } from "@vc/shared";
import { useState, type FormEvent, type ReactNode } from "react";
import { usePortalQuery } from "@/components/portal/usePortalQuery";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { Field, Input } from "@/components/ui/form";
import { apiPatch } from "@/lib/api";
import { formatPhone } from "@/lib/phone";
import { DataTable, TD } from "../table/DataTable";
import { SearchBox } from "../table/SearchBox";
import { StatusFilter, statusOptions } from "../table/StatusFilter";
import { listApiPath, useListParams } from "../table/useListParams";
import { writeError } from "./errors";
import { STAMP_ORDER_STATUS_META, formatDateTime, formatRupees } from "./format";
import { ListSection } from "./ListSection";
import { Notice } from "./Notice";
import { PageHeader } from "./PageHeader";
import { StatusPill } from "./StatusPill";

export const STAMP_ORDERS_PAGE_SIZE = 20;
const SPEC = { status: { default: "ALL", allowed: ["ALL", ...STAMP_ORDER_STATUSES], upper: true } };
const OPTIONS = statusOptions(STAMP_ORDER_STATUSES, (s) => STAMP_ORDER_STATUS_META[s].label);

/** Statuses an order may move to next (STAMP_ORDER_FLOW from @vc/shared; the API answers 409 for anything else). */
export const nextStatuses = (status: StampOrderStatus): readonly StampOrderStatus[] => STAMP_ORDER_FLOW[status] ?? [];

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)] gap-2 border-b border-border py-2 last:border-0">
      <dt className="text-sm text-ink-soft">{label}</dt>
      <dd className="min-w-0 font-medium break-words whitespace-pre-wrap text-ink">{children}</dd>
    </div>
  );
}

function OrderDialog({
  order,
  notice,
  onClose,
  onSaved,
}: {
  order: AdminStampOrderDto;
  notice: string | null;
  onClose: () => void;
  onSaved: (o: AdminStampOrderDto, message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [priceError, setPriceError] = useState<string | null>(null);
  const [price, setPrice] = useState(order.price === undefined || order.price === null ? "" : String(order.price));
  const [confirmCancel, setConfirmCancel] = useState(false);
  const next = nextStatuses(order.status);

  async function patch(body: { status?: StampOrderStatus; price?: number | null }, message: (o: AdminStampOrderDto) => string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setPriceError(null);
    try {
      const updated = await apiPatch<AdminStampOrderDto>(`/admin/stamp-orders/${encodeURIComponent(order.id)}`, body);
      setConfirmCancel(false);
      onSaved(updated, message(updated));
    } catch (err) {
      const e = writeError(err);
      if (!e) return;
      if (e.fields?.price) setPriceError(e.fields.price);
      else setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  function savePrice(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const raw = price.trim();
    if (raw === "") return void patch({ price: null }, (o) => `Price removed from order ${o.orderNo}.`);
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 0 || n > 100000) {
      setPriceError("Enter a whole number of rupees from 0 to 100000");
      return;
    }
    void patch({ price: n }, (o) => `Price of order ${o.orderNo} set to ${formatRupees(o.price)}.`);
  }

  function move(to: StampOrderStatus) {
    if (to === "CANCELLED" && !confirmCancel) return setConfirmCancel(true);
    void patch({ status: to }, (o) => `Order ${o.orderNo} is now ${STAMP_ORDER_STATUS_META[o.status].label}.`);
  }

  return (
    <Dialog title={`Stamp order ${order.orderNo}`} onClose={onClose} busy={busy} className="max-w-2xl">
      <div className="space-y-5" data-testid="stamp-order-detail">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-ink-soft">Status:</span>
          <StatusPill meta={STAMP_ORDER_STATUS_META[order.status]} status={order.status} testId="stamp-order-status" />
        </div>
        <dl>
          <Row label="Customer">{order.customerName}</Row>
          <Row label="Mobile">
            <a href={`tel:+91${order.mobile}`} className="text-brand-700 tabular-nums hover:underline">
              {formatPhone(order.mobile)}
            </a>
          </Row>
          {order.email ? (
            <Row label="Email">
              <a href={`mailto:${order.email}`} className="break-all text-brand-700 hover:underline">
                {order.email}
              </a>
            </Row>
          ) : null}
          <Row label="Stamp">
            {order.stampType}
            {order.size ? ` (${order.size})` : ""}
          </Row>
          <Row label="Quantity">{order.quantity}</Row>
          <Row label="Text on stamp">{order.requiredText}</Row>
          <Row label="Address">{order.address}</Row>
          <Row label="Ordered">{formatDateTime(order.createdAt)}</Row>
        </dl>

        <div>
          <p className="text-sm font-semibold text-navy-900">Reference image</p>
          {order.referenceImageUrl ? (
            <a href={order.referenceImageUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block">
              {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL of a private file */}
              <img
                src={order.referenceImageUrl}
                alt={`Reference image for order ${order.orderNo}`}
                className="max-h-64 max-w-full rounded-md border border-border object-contain"
                data-testid="reference-image"
              />
              <span className="mt-1 block text-sm text-brand-700 underline">Open full size (new tab)</span>
            </a>
          ) : (
            <p className="text-sm text-ink-soft">No image was uploaded.</p>
          )}
        </div>

        <form onSubmit={savePrice} noValidate className="grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-[minmax(0,14rem)_auto] sm:items-start">
          <Field label="Price (₹)" hint="Leave empty to remove the price" error={priceError}>
            <Input name="price" type="number" inputMode="numeric" min={0} max={100000} step={1} value={price} onChange={(e) => setPrice(e.target.value)} />
          </Field>
          <Button type="submit" variant="outline" disabled={busy} className="sm:mt-[1.85rem]" data-testid="save-price">
            Save price
          </Button>
        </form>

        <div className="space-y-2">
          <p className="text-sm font-semibold text-navy-900">Move order</p>
          {next.length === 0 ? (
            <p className="text-sm text-ink-soft">This order is {STAMP_ORDER_STATUS_META[order.status].label.toLowerCase()}; its status cannot change any more.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {next.map((to) => (
                <Button
                  key={to}
                  variant={to === "CANCELLED" ? "danger" : "primary"}
                  size="sm"
                  disabled={busy}
                  onClick={() => move(to)}
                  data-testid="order-status-action"
                  data-to={to}
                >
                  {STAMP_ORDER_STATUS_META[to].action}
                </Button>
              ))}
            </div>
          )}
          {confirmCancel ? (
            <div className="space-y-2 rounded-md border border-danger-700/25 bg-danger-50 p-3" role="group" aria-label="Confirm cancelling">
              <p className="text-sm text-ink">Cancel order {order.orderNo}? A cancelled order cannot be reopened.</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="danger" size="sm" loading={busy} onClick={() => move("CANCELLED")} data-testid="confirm-action">
                  Yes, cancel the order
                </Button>
                <Button variant="outline" size="sm" disabled={busy} onClick={() => setConfirmCancel(false)}>
                  Keep the order
                </Button>
              </div>
            </div>
          ) : null}
        </div>
        {error ? <Alert tone="error">{error}</Alert> : null}
        {notice && !error ? <Alert tone="success">{notice}</Alert> : null}
      </div>
    </Dialog>
  );
}

/** /admin/stamp-orders: status filter, search, paging; "View" opens the order (image, price, allowed status moves). */
export function AdminStampOrders() {
  const { params, update } = useListParams(SPEC);
  const q = usePortalQuery<Paginated<AdminStampOrderDto>>(params ? listApiPath("/admin/stamp-orders", params, STAMP_ORDERS_PAGE_SIZE, ["status"]) : null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const open = q.data?.items.find((o) => o.id === openId) ?? null;

  function onSaved(updated: AdminStampOrderDto, message: string) {
    if (q.data) q.setData({ ...q.data, items: q.data.items.map((o) => (o.id === updated.id ? updated : o)) });
    setNotice(message);
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Stamp Orders" titleHi="स्टाम्प ऑर्डर" />
      <Card>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-[14rem_minmax(0,1fr)] md:items-start">
          <StatusFilter value={params?.status ?? "ALL"} options={OPTIONS} onChange={(v) => update({ status: v })} />
          <SearchBox value={params?.q ?? ""} onSearch={(text) => update({ q: text })} hint="Order No, name or mobile" />
        </div>
      </Card>
      {!open ? <Notice message={notice} /> : null}
      <ListSection title="Stamp orders" {...q} onPage={(p) => update({ page: String(p) })} emptyTitle="No stamp orders match these filters" emptyHint="Try another status or clear the search.">
        {(items) => (
          <DataTable caption="Stamp orders" columns={["Order No", "Customer", "Stamp", "Qty", "Price", "Ordered", "Status", { label: "Actions", srOnly: true }]}>
            {items.map((o) => (
              <tr key={o.id} data-testid="stamp-order-row" data-status={o.status}>
                <th scope="row" className={`${TD} font-semibold whitespace-nowrap tabular-nums`}>
                  {o.orderNo}
                </th>
                <td className={TD}>
                  <span className="block font-semibold">{o.customerName}</span>
                  <a href={`tel:+91${o.mobile}`} className="block whitespace-nowrap text-brand-700 tabular-nums hover:underline">
                    {formatPhone(o.mobile)}
                  </a>
                </td>
                <td className={TD}>
                  {o.stampType}
                  {o.size ? <span className="block text-ink-soft">{o.size}</span> : null}
                </td>
                <td className={`${TD} tabular-nums`}>{o.quantity}</td>
                <td className={`${TD} whitespace-nowrap tabular-nums`}>{o.price === undefined || o.price === null ? "—" : formatRupees(o.price)}</td>
                <td className={`${TD} whitespace-nowrap`}>{formatDateTime(o.createdAt)}</td>
                <td className={TD}>
                  <StatusPill meta={STAMP_ORDER_STATUS_META[o.status]} status={o.status} testId="stamp-order-status" />
                </td>
                <td className={`${TD} text-right`}>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setNotice(null);
                      setOpenId(o.id);
                    }}
                    data-testid="stamp-order-view"
                  >
                    View<span className="sr-only"> order {o.orderNo}</span>
                  </Button>
                </td>
              </tr>
            ))}
          </DataTable>
        )}
      </ListSection>
      {open ? (
        <OrderDialog key={open.id} order={open} notice={notice} onClose={() => setOpenId(null)} onSaved={onSaved} />
      ) : null}
    </div>
  );
}
