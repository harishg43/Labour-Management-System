export default function LoadingSpinner({ label = 'Loading data...' }) {
  return (
    <div className="loading-wrap">
      <div className="spinner" />
      <span>{label}</span>
    </div>
  );
}
