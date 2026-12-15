import { createContext } from 'react';

/**
 * The id of the description of the `SettingRow` a control sits in.
 *
 * Base UI's own controls read the description from its `Field` context. A
 * control this package draws itself — `Combobox`'s trigger below `md` — is not
 * one of those, and reads this to set `aria-describedby`.
 */
export const FieldDescriptionContext = createContext<string | undefined>(undefined);
