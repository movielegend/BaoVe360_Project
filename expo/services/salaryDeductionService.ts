import { API } from "@/constants/api";

export type DeductionStatus =
  | "PROPOSED"
  | "EMPLOYEE_RESPONDED"
  | "APPROVED"
  | "REJECTED";

export interface SalaryDeduction {
  id:                number;
  work_item_id:      number;
  employee_id:       number;
  reason:            string;
  proposed_amount:   number;
  proposed_by:       number;
  proposed_at:       string;
  employee_response: string | null;
  responded_at:      string | null;
  status:            DeductionStatus;
  approved_by:       number | null;
  approved_at:       string | null;
  final_amount:      number | null;
  rejection_reason:  string | null;
  payroll_id:        number | null;
  created_at:        string;
  updated_at:        string;
  // Joined fields
  work_item_title:   string;
  work_item_code:    string;
  employee_name:     string;
  proposed_by_name:  string;
  approved_by_name:  string | null;
}

export interface DeductionListResponse {
  items: SalaryDeduction[];
  total: number;
  page:  number;
  limit: number;
}

const authHeaders = (token: string) => ({
  Authorization: `Bearer ${token}`,
  "Content-Type": "application/json",
});

export async function fetchDeductions(
  token: string,
  params: { status?: string; page?: number; limit?: number } = {}
): Promise<DeductionListResponse> {
  const qs = new URLSearchParams();
  if (params.status) qs.set("status", params.status);
  if (params.page)   qs.set("page",   String(params.page));
  if (params.limit)  qs.set("limit",  String(params.limit));

  const url = qs.toString()
    ? `${API.V2.SALARY_DEDUCTIONS.LIST}?${qs}`
    : API.V2.SALARY_DEDUCTIONS.LIST;

  const res = await fetch(url, { headers: authHeaders(token) });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Lỗi tải dữ liệu");
  return res.json();
}

export async function fetchDeductionById(token: string, id: number): Promise<SalaryDeduction> {
  const res = await fetch(API.V2.SALARY_DEDUCTIONS.DETAIL(id), { headers: authHeaders(token) });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Lỗi tải dữ liệu");
  return res.json();
}

export async function proposeDeduction(
  token: string,
  body: { workItemId: number; employeeId: number; reason: string; proposedAmount: number }
): Promise<{ id: number }> {
  const res = await fetch(API.V2.SALARY_DEDUCTIONS.LIST, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Không thể tạo đề xuất");
  return data;
}

export async function respondToDeduction(
  token: string,
  id: number,
  response: string
): Promise<void> {
  const res = await fetch(API.V2.SALARY_DEDUCTIONS.RESPOND(id), {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({ response }),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Không thể gửi giải trình");
}

export async function approveDeduction(
  token: string,
  id: number,
  finalAmount: number
): Promise<void> {
  const res = await fetch(API.V2.SALARY_DEDUCTIONS.APPROVE(id), {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({ finalAmount }),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Không thể duyệt");
}

export async function rejectDeduction(
  token: string,
  id: number,
  rejectionReason: string
): Promise<void> {
  const res = await fetch(API.V2.SALARY_DEDUCTIONS.REJECT(id), {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({ rejectionReason }),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Không thể từ chối");
}
