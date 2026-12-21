import core from 'eslint-config-next/core-web-vitals';
const config = [...core, {rules: {'react-hooks/set-state-in-effect': 'warn'}}];
export default config;
