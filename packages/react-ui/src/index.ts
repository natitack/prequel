/**
 * `@workers/react-ui`: the shared design system: components, the OKLCH theme engine and tokens.
 * Source-first, no build step: import `@workers/react-ui/styles/app.css` after Tailwind.
 * That stylesheet registers this package's source with Tailwind, which follows no symlinks.
 */

export { Button, buttonVariants } from './components/Button';
export type { ButtonProps, ButtonVariant, ButtonColor, ButtonSize } from './components/Button';

export {
  Card,
  CardHeader,
  CardContent,
  CardFooter,
  CardAction,
  cardVariants,
  cardHeaderVariants,
  cardContentVariants,
  cardFooterVariants,
  cardActionVariants,
  cardHeaderIconVariants,
} from './components/Card';
export type {
  CardProps,
  CardVariant,
  CardSize,
  CardRadius,
  IconColor,
  CardHeaderProps,
  CardContentProps,
  CardFooterProps,
  CardActionProps,
} from './components/Card';

export { Alert, alertVariants } from './components/Alert';
export type { AlertProps, AlertVariant } from './components/Alert';

export { ErrorBoundary } from './components/ErrorBoundary';
export type { ErrorBoundaryProps } from './components/ErrorBoundary';

export { Spinner, spinnerVariants } from './components/Spinner';
export type { SpinnerProps, SpinnerSize } from './components/Spinner';

export { Badge, badgeVariants } from './components/Badge';
export type { BadgeProps, BadgeVariant, BadgeColor, BadgeSize } from './components/Badge';

export {
  DataTable,
  dataTableContainerVariants,
  dataTableVariants,
  dataTableTheadVariants,
  dataTableHeaderCellVariants,
  dataTableBodyVariants,
  dataTableRowVariants,
  dataTableCellVariants,
  dataTableMobileCardVariants,
  dataTableSummaryListVariants,
  dataTableSummaryRowVariants,
  dataTableSummaryDetailVariants,
  dataTableSummaryHeaderVariants,
  dataTableSortBarVariants,
  dataTableSortChipVariants,
} from './components/DataTable';
export type {
  DataTableProps,
  ColumnDef,
  SortDirection,
  ColumnRole,
  DataTableMobileMode,
} from './components/DataTable';

export {
  Tabs,
  TabList,
  Tab,
  TabPanel,
  tabsVariants,
  tabsListVariants,
  tabsTriggerVariants,
  tabsContentVariants,
} from './components/Tabs';
export type { TabsProps, TabListProps, TabProps, TabPanelProps } from './components/Tabs';

export { Input, inputVariants } from './components/Input';
export type { InputProps, InputSize } from './components/Input';

export {
  SegmentedControl,
  segmentedControlVariants,
  segmentedItemVariants,
} from './components/SegmentedControl';
export type {
  SegmentedControlProps,
  SegmentedOption,
  SegmentedSize,
} from './components/SegmentedControl';

export {
  BottomSheet,
  bottomSheetOverlayVariants,
  bottomSheetContentVariants,
  bottomSheetHandleVariants,
  bottomSheetHandleBarVariants,
  bottomSheetHeaderVariants,
  bottomSheetTitleVariants,
  bottomSheetBodyVariants,
} from './components/BottomSheet';
export type { BottomSheetProps } from './components/BottomSheet';

export {
  Drawer,
  drawerOverlayVariants,
  drawerContentVariants,
  drawerBodyVariants,
} from './components/Drawer';
export type { DrawerProps, DrawerSide, DrawerSurface, DrawerWidth } from './components/Drawer';

export {
  PaneHeader,
  paneHeaderVariants,
  paneHeaderTitleVariants,
  paneHeaderStackVariants,
} from './components/PaneHeader';
export type {
  PaneHeaderProps,
  PaneHeaderTopInset,
  PaneHeaderEnd,
  PaneSide,
} from './components/PaneHeader';
export { PaneToggle, paneCollapseIcon, paneExpandIcon } from './components/PaneToggle';
export type { PaneToggleProps } from './components/PaneToggle';

export {
  SidebarShell,
  sidebarShellVariants,
  sidebarShellRailVariants,
  sidebarShellRailBodyVariants,
  sidebarShellMainVariants,
  useSidebarRailShown,
} from './components/SidebarShell';
export type { SidebarShellProps } from './components/SidebarShell';

export { SkipLink, skipLinkVariants } from './components/SkipLink';
export type { SkipLinkProps } from './components/SkipLink';

export { Kbd, kbdVariants } from './components/Kbd';
export type { KbdProps, KbdVariant, KbdSize } from './components/Kbd';

export {
  NavigationMenu,
  navigationMenuListVariants,
  navigationMenuLinkVariants,
} from './components/NavigationMenu';
export type { NavigationMenuProps, NavigationMenuLinkProps } from './components/NavigationMenu';
export { Separator, separatorVariants } from './components/Separator';
export type { SeparatorProps, SeparatorOrientation, SeparatorColor } from './components/Separator';
export { Skeleton, skeletonVariants } from './components/Skeleton';
export type { SkeletonProps } from './components/Skeleton';

export {
  Collapsible,
  collapsibleTriggerVariants,
  collapsibleContentVariants,
} from './components/Collapsible';
export type { CollapsibleTriggerProps, CollapsibleContentProps } from './components/Collapsible';
export { DisclosureCard, disclosureCardVariants } from './components/DisclosureCard';
export type { DisclosureCardProps } from './components/DisclosureCard';

export {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
  SelectGroup,
  SelectGroupLabel,
  selectTriggerVariants,
  selectContentVariants,
  selectItemVariants,
  selectGroupLabelVariants,
} from './components/Select';
export type {
  SelectProps,
  SelectTriggerProps,
  SelectValueProps,
  SelectContentProps,
  SelectItemProps,
  SelectGroupProps,
  SelectGroupLabelProps,
  SelectSize,
} from './components/Select';

export { Textarea, textareaVariants } from './components/Textarea';
export type { TextareaProps, TextareaSize } from './components/Textarea';

export { Checkbox, checkboxVariants, checkboxBoxVariants } from './components/Checkbox';
export type { CheckboxProps, CheckboxSize } from './components/Checkbox';

export {
  Switch,
  switchVariants,
  switchTrackVariants,
  switchThumbVariants,
} from './components/Switch';
export type { SwitchProps, SwitchSize } from './components/Switch';

export {
  Slider,
  sliderVariants,
  sliderTrackVariants,
  sliderIndicatorVariants,
  sliderThumbVariants,
} from './components/Slider';
export type { SliderProps, SliderSize, SliderValue, SliderMark } from './components/Slider';

export {
  Dialog,
  dialogOverlayVariants,
  dialogContentVariants,
  dialogHeaderVariants,
  dialogTitleVariants,
  dialogDescriptionVariants,
  dialogCloseVariants,
  dialogBodyVariants,
  dialogFooterVariants,
} from './components/Dialog';
export type {
  DialogProps,
  DialogHeaderProps,
  DialogBodyProps,
  DialogDescriptionProps,
  DialogFooterProps,
  DialogMaxWidth,
} from './components/Dialog';

export {
  AlertDialog,
  alertDialogOverlayVariants,
  alertDialogContentVariants,
  alertDialogTitleVariants,
  alertDialogDescriptionVariants,
  alertDialogActionsVariants,
} from './components/AlertDialog';
export type {
  AlertDialogProps,
  AlertDialogTitleProps,
  AlertDialogDescriptionProps,
  AlertDialogActionsProps,
  AlertDialogCancelProps,
  AlertDialogActionProps,
  AlertDialogTone,
} from './components/AlertDialog';

export { PreviewCard, previewCardVariants } from './components/PreviewCard';
export type { PreviewCardProps } from './components/PreviewCard';
export {
  Accordion,
  accordionVariants,
  accordionTriggerVariants,
  accordionPanelVariants,
} from './components/Accordion';
export type {
  AccordionProps,
  AccordionItemProps,
  AccordionTriggerProps,
  AccordionPanelProps,
} from './components/Accordion';
export {
  ToggleGroup,
  toggleGroupVariants,
  toggleGroupItemVariants,
} from './components/ToggleGroup';
export type {
  ToggleGroupProps,
  ToggleGroupItemProps,
  ToggleGroupSize,
} from './components/ToggleGroup';
export { Popover, popoverVariants } from './components/Popover';
export type { PopoverProps } from './components/Popover';

export {
  Menu,
  menuVariants,
  menuItemVariants,
  menuLabelVariants,
  menuSeparatorVariants,
  menuRadioItemVariants,
} from './components/Menu';
export type {
  MenuContentProps,
  MenuItemProps,
  MenuCheckboxItemProps,
  MenuSeparatorProps,
  MenuRadioItemProps,
  MenuGroupProps,
  MenuLabelProps,
  MenuSubTriggerProps,
  MenuShortcutProps,
  MenuItemTone,
} from './components/Menu';
export { ContextMenu } from './components/ContextMenu';
export type { ContextMenuContentProps } from './components/ContextMenu';

export { Tooltip, tooltipVariants, tooltipArrowVariants } from './components/Tooltip';

export {
  ToastProvider,
  useToast,
  toastVariants,
  toastViewportVariants,
  toastTitleVariants,
  toastDescriptionVariants,
  toastCloseVariants,
} from './components/ToastProvider';
export type {
  ToastProviderProps,
  ToastOptions,
  ToastApi,
  ToastVariant,
} from './components/ToastProvider';

export { ConfirmButton } from './components/ConfirmButton';
export type { ConfirmButtonProps } from './components/ConfirmButton';

export {
  SelectionToolbar,
  selectionToolbarVariants,
  selectionToolbarCountVariants,
  selectionToolbarHintVariants,
  selectionToolbarActionsVariants,
} from './components/SelectionToolbar';
export type { SelectionToolbarProps } from './components/SelectionToolbar';

// Layout and responsive primitives: one container and one section rhythm for
// every app, so no app grows its own container string.
export { PageContainer, pageContainerVariants } from './components/PageContainer';
export type {
  PageContainerProps,
  ContainerSize,
  ContainerElement,
} from './components/PageContainer';

export { PageSection, pageSectionVariants } from './components/PageSection';
export type { PageSectionProps, SectionSize, SectionElement } from './components/PageSection';

export { AppShell } from './components/AppShell';
export type {
  AppShellProps,
  AppShellDestination,
  AppShellLinkComponent,
  AppShellAppBarBrand,
  AppShellAppBarPlacement,
  AppShellAppBarVisibility,
} from './components/AppShell';

export {
  SidePanel,
  sidePanelBodyVariants,
  sidePanelDockVariants,
  useSidePanelDocked,
} from './components/SidePanel';
export type { SidePanelDockAt, SidePanelProps } from './components/SidePanel';
export { Listings, listingsVariants, listingCardVariants } from './components/Listings';
export type { Listing, ListingFact, ListingsProps } from './components/Listings';
export { StatGrid, statGridVariants } from './components/StatGrid';
export type { StatGridProps, StatGridElement } from './components/StatGrid';
export { StatTile } from './components/StatTile';
export type { StatTileProps } from './components/StatTile';

export {
  ScrollRail,
  scrollRailVariants,
  scrollRailScrollerVariants,
  scrollRailFadeVariants,
  scrollRailControlVariants,
} from './components/ScrollRail';
export type {
  ScrollRailProps,
  ScrollRailSnap,
  ScrollRailGap,
  ScrollRailSurface,
} from './components/ScrollRail';

export { ChartFrame, chartFrameVariants } from './components/ChartFrame';
export type {
  ChartFrameProps,
  ChartFrameMetrics,
  ChartFrameRatio,
  ChartFrameVariant,
} from './components/ChartFrame';

export { IconButton, iconButtonVariants } from './components/IconButton';
export type { IconButtonProps, IconButtonSize } from './components/IconButton';

export { TextLink, textLinkVariants, visitedLinkClass } from './components/TextLink';
export { Thumbnail, thumbnailVariants, thumbnailImageVariants } from './components/Thumbnail';
export type { ThumbnailProps } from './components/Thumbnail';
export { Lightbox } from './components/Lightbox';
export {
  Breadcrumbs,
  breadcrumbsVariants,
  breadcrumbStepVariants,
  type BreadcrumbItem,
  type BreadcrumbsProps,
} from './components/Breadcrumbs';
export type { LightboxPictureProps, LightboxProps } from './components/Lightbox';
export {
  DisclosureRow,
  disclosureRowSummaryVariants,
  type DisclosureRowProps,
} from './components/DisclosureRow';
export type { TextLinkProps } from './components/TextLink';

// What a data surface shows while it has no data to show.
export {
  LoadingState,
  EmptyState,
  ErrorState,
  InlineError,
  QueryBody,
  errorStatus,
  loadingStateVariants,
  emptyStateVariants,
  errorStateVariants,
  inlineErrorVariants,
} from './components/DataStates';
export type {
  LoadingStateProps,
  EmptyStateProps,
  EmptyStateVariant,
  ErrorStateProps,
  InlineErrorProps,
  QueryBodyProps,
  QueryLike,
} from './components/DataStates';

export {
  SectionCard,
  sectionCardHeaderVariants,
  sectionCardTitleVariants,
} from './components/SectionCard';
export type { SectionCardProps } from './components/SectionCard';

export { InfoTip, infoTipContentVariants } from './components/InfoTip';
export type { InfoTipProps } from './components/InfoTip';

export { ToneBadge } from './components/ToneBadge';
export type { ToneBadgeProps, StatusTone } from './components/ToneBadge';

export {
  HistoryStrip,
  historyStripVariants,
  historyStripCellVariants,
} from './components/HistoryStrip';
export type {
  HistoryStripProps,
  HistoryStripCell,
  HistoryStripTone,
} from './components/HistoryStrip';

export { PageHeader, pageHeaderVariants, pageHeaderTitleVariants } from './components/PageHeader';
export type { PageHeaderProps } from './components/PageHeader';

export {
  NumberField,
  numberFieldVariants,
  numberFieldButtonVariants,
  numberFieldInputVariants,
} from './components/NumberField';
export type { NumberFieldProps, NumberFieldSize } from './components/NumberField';

export {
  Meter,
  meterVariants,
  meterTrackVariants,
  meterIndicatorVariants,
} from './components/Meter';
export type { MeterProps, MeterTone, MeterSize } from './components/Meter';

export {
  RadioGroup,
  radioGroupVariants,
  radioGroupItemVariants,
  radioVariants,
  radioSwatchVariants,
  radioSwatchDiscVariants,
} from './components/RadioGroup';
export type {
  RadioGroupProps,
  RadioGroupItemProps,
  RadioGroupSwatchProps,
} from './components/RadioGroup';

export { FilterSheet, filterSheetPanelVariants } from './components/FilterSheet';
export type { FilterSheetProps } from './components/FilterSheet';

export {
  Combobox,
  comboboxPositionerVariants,
  comboboxPopupVariants,
  comboboxSheetPanelVariants,
  comboboxSearchVariants,
  comboboxIconTriggerVariants,
  comboboxInputVariants,
  comboboxToolbarVariants,
  comboboxListVariants,
  comboboxItemVariants,
  comboboxEmptyVariants,
  comboboxFooterVariants,
} from './components/Combobox';
export type { ComboboxProps, ComboboxItemState, ComboboxTrigger } from './components/Combobox';

export {
  SearchField,
  searchFieldVariants,
  searchFieldInputVariants,
  searchFieldClearVariants,
} from './components/SearchField';
export type { SearchFieldProps } from './components/SearchField';

export { Chip, chipVariants, chipHitVariants, chipFaceVariants } from './components/Chip';
export type { ChipProps, ChipSize } from './components/Chip';

export {
  DockedSheet,
  dockedSheetVariants,
  dockedSheetHandleVariants,
} from './components/DockedSheet';
export type {
  DockedSheetProps,
  DockedSheetRevealProps,
  DockedSheetSnapPoint,
  DockedSheetState,
} from './components/DockedSheet';

export { InlineEdit } from './components/InlineEdit';
export type { InlineEditProps } from './components/InlineEdit';

export {
  CodeBlock,
  codeBlockVariants,
  codeBlockHeaderVariants,
  codeBlockPreVariants,
} from './components/CodeBlock';
export type { CodeBlockProps } from './components/CodeBlock';

export { CopyButton } from './components/CopyButton';
export type { CopyButtonProps } from './components/CopyButton';

// The one responsive hook. Deliberately a last resort — see its header for the
// three cases that justify it; everything else stays in classes.
export {
  useBreakpoint,
  useMediaQuery,
  useHardwareKeyboard,
  BREAKPOINTS,
} from './hooks/useBreakpoint';
export type { Breakpoint } from './hooks/useBreakpoint';

// Route effects. Router-agnostic: each takes a string, not a router.
export { useRouteFocus } from './hooks/useRouteFocus';
export { useDocumentTitle } from './hooks/useDocumentTitle';

// Press gestures: a hold, a tap, a drag, and a stepper that repeats while held.
// The arithmetic is pure in `lib/press.ts`, which is also the `./press` entry a
// Playwright spec or a plain-node script reads a threshold from — so a spec
// cannot assert a number the app does not use.
export { usePress } from './hooks/usePress';
export type { PressOptions, PressHandlers, PressDelta } from './hooks/usePress';
export { fitCount, useFitCount } from './hooks/useFitCount';
export type { FitCountOptions } from './hooks/useFitCount';
export { useHoldRepeat } from './hooks/useHoldRepeat';
export type { HoldRepeatHandlers } from './hooks/useHoldRepeat';
export {
  HOLD_MS,
  MOVE_TOLERANCE_PX,
  REPEAT_START_MS,
  REPEAT_FLOOR_MS,
  nextRepeatDelay,
  beginPress,
  exceedsTolerance,
  releaseOutcome,
} from './lib/press';
export type { PressState, ReleaseOutcome } from './lib/press';

export { downloadBlob, toFilenameStem } from './lib/download';
export { getPortalContainer, getPortalContainerRef } from './lib/portal';
export { Z_DIALOG, Z_POPOVER, Z_TOOLTIP } from './lib/z-index';

// Markdown rendering. XSS-safe by construction: React children only, never
// `dangerouslySetInnerHTML`. The parsers are exported alongside the components
// because knip flags an export used only by tests.
export { MarkdownView, type MarkdownViewProps } from './markdown/MarkdownView';
export { parseBlocks, type MdBlock } from './markdown/blocks';
export { parseInline, safeHref, type InlineToken } from './markdown/inline';

export { cn } from './lib/cn';
