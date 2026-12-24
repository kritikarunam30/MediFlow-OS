import { Alert } from "./ui.jsx";

const SampleNotice = ({ children }) => (
  <Alert tone="warning">
    <strong>Simulated.</strong> {children}
  </Alert>
);

export default SampleNotice;
