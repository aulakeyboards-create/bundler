declare module 'ink-text-input' {
  import {ComponentType} from 'react';
  type Props = {
    value: string;
    placeholder?: string;
    onChange?: (value: string) => void;
    onSubmit?: (value: string) => void;
    focus?: boolean;
  };
  const TextInput: ComponentType<Props>;
  export default TextInput;
}


