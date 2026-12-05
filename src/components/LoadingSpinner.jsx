import { t as translateUI } from '../utils/i18n';

export default function LoadingSpinner({ label = 'Loading data...' }) {
  return (
    <div className="loading-wrap">
      <div className="spinner" />
      <span>{translateUI(label)}</span>
    </div>
  );
}
