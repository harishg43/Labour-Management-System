import { t as translateUI, translateExact } from '../utils/i18n';
export function AttendanceBadge({ status }) {
  if (status === 'Present') {
    return <span className="badge badge-green">{translateUI("Present")}</span>;
  }
  if (status === 'Half Day') {
    return <span className="badge badge-amber">{translateUI("Half Day")}</span>;
  }
  if (status === 'Absent') {
    return <span className="badge badge-red">{translateUI("Absent")}</span>;
  }
  if (status === 'Leave') {
    return <span className="badge badge-gray">{translateUI("Leave")}</span>;
  }
  return <span className="badge badge-gray">{translateExact(status || '-')}</span>;
}

export function LabourStatusBadge({ status }) {
  if (status === 'Active') {
    return <span className="badge badge-green">{translateUI("Active")}</span>;
  }
  return <span className="badge badge-gray">{translateUI("Inactive")}</span>;
}

export function PaymentMethodBadge({ method }) {
  if (method === 'GPay') {
    return <span className="badge badge-blue">{translateUI("GPay")}</span>;
  }
  if (method === 'UPI') {
    return <span className="badge badge-blue">{translateUI("UPI")}</span>;
  }
  if (method === 'Bank' || method === 'Bank Transfer') {
    return <span className="badge badge-green">{translateUI("Bank Transfer")}</span>;
  }
  return <span className="badge badge-amber">{translateExact(method || 'Cash')}</span>;
}
