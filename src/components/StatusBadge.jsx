export function AttendanceBadge({ status }) {
  if (status === 'Present') {
    return <span className="badge badge-green">Present</span>;
  }
  if (status === 'Half Day') {
    return <span className="badge badge-amber">Half Day</span>;
  }
  if (status === 'Absent') {
    return <span className="badge badge-red">Absent</span>;
  }
  if (status === 'Leave') {
    return <span className="badge badge-gray">Leave</span>;
  }
  return <span className="badge badge-gray">{status || '-'}</span>;
}

export function LabourStatusBadge({ status }) {
  if (status === 'Active') {
    return <span className="badge badge-green">Active</span>;
  }
  return <span className="badge badge-gray">Inactive</span>;
}

export function PaymentMethodBadge({ method }) {
  if (method === 'GPay') {
    return <span className="badge badge-blue">GPay</span>;
  }
  if (method === 'UPI') {
    return <span className="badge badge-blue">UPI</span>;
  }
  if (method === 'Bank' || method === 'Bank Transfer') {
    return <span className="badge badge-green">Bank Transfer</span>;
  }
  return <span className="badge badge-amber">{method || 'Cash'}</span>;
}
