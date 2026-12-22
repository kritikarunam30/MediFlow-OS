const SampleNotice = ({ children }) => (
  <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
    <strong>Simulated.</strong> {children}
  </p>
);

export default SampleNotice;
