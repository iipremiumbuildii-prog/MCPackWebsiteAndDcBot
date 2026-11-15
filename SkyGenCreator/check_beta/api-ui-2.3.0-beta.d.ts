// Type definitions for Minecraft Bedrock Edition script APIs
// Project: https://docs.microsoft.com/minecraft/creator/
// Definitions by: Jake Shirley <https://github.com/JakeShirley>
//                 Mike Ammerlaan <https://github.com/mammerla>
/* *****************************************************************************
   Copyright (c) Microsoft Corporation.
   ***************************************************************************** */
import * as minecraftcommon from '@minecraft/common';
import * as minecraftserver from '@minecraft/server';
export enum DataDrivenScreenClosedReason {
    ClientClosed = 'ClientClosed',
    ServerClosed = 'ServerClosed',
    UserBusy = 'UserBusy',
}
export enum FormCancelationReason {
    UserBusy = 'UserBusy',
    UserClosed = 'UserClosed',
}
export enum FormRejectReason {
    MalformedResponse = 'MalformedResponse',
    PlayerQuit = 'PlayerQuit',
    ServerShutdown = 'ServerShutdown',
}
export enum FormVisibilityErrorReason {
    AlreadyShowing = 'AlreadyShowing',
    NotShowing = 'NotShowing',
}
export enum TextFilteringError {
    DisabledByPlayer = 'DisabledByPlayer',
    TextProcessorServiceUnreachable = 'TextProcessorServiceUnreachable',
    Unknown = 'Unknown',
}
export class ActionFormData {
    body(bodyText: minecraftserver.RawMessage | string): ActionFormData;
    button(text: minecraftserver.RawMessage | string, iconPath?: string): ActionFormData;
    divider(): ActionFormData;
    header(text: minecraftserver.RawMessage | string): ActionFormData;
    label(text: minecraftserver.RawMessage | string): ActionFormData;
    /*NO-READONLY*/
    show(player: minecraftserver.Player): Promise<ActionFormResponse>;
    title(titleText: minecraftserver.RawMessage | string): ActionFormData;
}
export class ActionFormResponse extends FormResponse {
    private constructor();
    readonly selection?: number;
}
export class CustomForm {
    constructor(
        player: minecraftserver.Player,
        title: ObservableString | ObservableUIRawMessage | string | UIRawMessage,
    );
    /*NO-READONLY*/
    button(
        label: ObservableString | ObservableUIRawMessage | string | UIRawMessage,
        onClick: () => void,
        options?: ButtonOptions,
    ): CustomForm;
    /*NO-READONLY*/
    close(): void;
    /*NO-READONLY*/
    closeButton(): CustomForm;
    /*NO-READONLY*/
    divider(options?: DividerOptions): CustomForm;
    /*NO-READONLY*/
    dropdown(
        label: ObservableString | ObservableUIRawMessage | string | UIRawMessage,
        value: ObservableNumber,
        items: DropdownItemData[],
        options?: DropdownOptions,
    ): CustomForm;
    /*NO-READONLY*/
    header(text: ObservableString | ObservableUIRawMessage | string | UIRawMessage, options?: TextOptions): CustomForm;
    /*NO-READONLY*/
    image(src: ObservableString | string, pack: ObservableString | string, options?: ImageOptions): CustomForm;
    /*NO-READONLY*/
    isShowing(): boolean;
    /*NO-READONLY*/
    label(text: ObservableString | ObservableUIRawMessage | string | UIRawMessage, options?: TextOptions): CustomForm;
    /*NO-READONLY*/
    show(): Promise<DataDrivenScreenClosedReason>;
    /*NO-READONLY*/
    slider(
        label: ObservableString | ObservableUIRawMessage | string | UIRawMessage,
        value: ObservableNumber,
        min: number | ObservableNumber,
        max: number | ObservableNumber,
        options?: SliderOptions,
    ): CustomForm;
    /*NO-READONLY*/
    spacer(options?: SpacingOptions): CustomForm;
    /*NO-READONLY*/
    textField(
        label: ObservableString | ObservableUIRawMessage | string | UIRawMessage,
        text: ObservableString,
        options?: TextFieldOptions,
    ): CustomForm;
    /*NO-READONLY*/
    toggle(
        label: ObservableString | ObservableUIRawMessage | string | UIRawMessage,
        toggled: ObservableBoolean,
        options?: ToggleOptions,
    ): CustomForm;
}
export class FormResponse {
    private constructor();
    readonly cancelationReason?: FormCancelationReason;
    readonly canceled: boolean;
}
export class MessageBox {
    constructor(
        player: minecraftserver.Player,
        title: ObservableString | ObservableUIRawMessage | string | UIRawMessage,
    );
    /*NO-READONLY*/
    body(body: ObservableString | ObservableUIRawMessage | string | UIRawMessage): MessageBox;
    /*NO-READONLY*/
    button1(
        label: ObservableString | ObservableUIRawMessage | string | UIRawMessage,
        tooltip?: ObservableString | ObservableUIRawMessage | string | UIRawMessage,
    ): MessageBox;
    /*NO-READONLY*/
    button1WithOptions(
        label: ObservableString | ObservableUIRawMessage | string | UIRawMessage,
        options?: MessageBoxButtonOptions,
    ): MessageBox;
    /*NO-READONLY*/
    button2(
        label: ObservableString | ObservableUIRawMessage | string | UIRawMessage,
        tooltip?: ObservableString | ObservableUIRawMessage | string | UIRawMessage,
    ): MessageBox;
    /*NO-READONLY*/
    button2WithOptions(
        label: ObservableString | ObservableUIRawMessage | string | UIRawMessage,
        options?: MessageBoxButtonOptions,
    ): MessageBox;
    /*NO-READONLY*/
    close(): void;
    /*NO-READONLY*/
    isShowing(): boolean;
    /*NO-READONLY*/
    show(): Promise<MessageBoxResult>;
}
export class MessageFormData {
    body(bodyText: minecraftserver.RawMessage | string): MessageFormData;
    button1(text: minecraftserver.RawMessage | string): MessageFormData;
    button2(text: minecraftserver.RawMessage | string): MessageFormData;
    /*NO-READONLY*/
    show(player: minecraftserver.Player): Promise<MessageFormResponse>;
    title(titleText: minecraftserver.RawMessage | string): MessageFormData;
}
export class MessageFormResponse extends FormResponse {
    private constructor();
    readonly selection?: number;
}
export class ModalFormData {
    divider(): ModalFormData;
    dropdown(
        label: minecraftserver.RawMessage | string,
        items: (minecraftserver.RawMessage | string)[],
        dropdownOptions?: ModalFormDataDropdownOptions,
    ): ModalFormData;
    header(text: minecraftserver.RawMessage | string): ModalFormData;
    label(text: minecraftserver.RawMessage | string): ModalFormData;
    /*NO-READONLY*/
    show(player: minecraftserver.Player): Promise<ModalFormResponse>;
    slider(
        label: minecraftserver.RawMessage | string,
        minimumValue: number,
        maximumValue: number,
        sliderOptions?: ModalFormDataSliderOptions,
    ): ModalFormData;
    submitButton(submitButtonText: minecraftserver.RawMessage | string): ModalFormData;
    textField(
        label: minecraftserver.RawMessage | string,
        placeholderText: minecraftserver.RawMessage | string,
        textFieldOptions?: ModalFormDataTextFieldOptions,
    ): ModalFormData;
    title(titleText: minecraftserver.RawMessage | string): ModalFormData;
    toggle(label: minecraftserver.RawMessage | string, toggleOptions?: ModalFormDataToggleOptions): ModalFormData;
}
export class ModalFormResponse extends FormResponse {
    private constructor();
    readonly formValues?: (boolean | number | string | undefined)[];
}
export class ObservableBoolean {
    /*EARLY-OK*/
    constructor(data: boolean, options?: ObservableOptions);
    /*EARLY-OK*/
    getData(): boolean;
    /*EARLY-OK*/
    setData(data: boolean): void;
    /*EARLY-OK*/
    subscribe(callback: (arg0: boolean) => void): (arg0: boolean) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: boolean) => void): boolean;
}
export class ObservableNumber {
    /*EARLY-OK*/
    constructor(data: number, options?: ObservableOptions);
    /*EARLY-OK*/
    getData(): number;
    /*EARLY-OK*/
    setData(data: number): void;
    /*EARLY-OK*/
    subscribe(callback: (arg0: number) => void): (arg0: number) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: number) => void): boolean;
}
export class ObservableString {
    /*EARLY-OK*/
    constructor(data: string, options?: ObservableOptions);
    /*EARLY-OK*/
    getData(): string;
    /*NO-READONLY*/
    getFilteredText(player: minecraftserver.Player): Promise<TextFilteringError[] | string>;
    /*EARLY-OK*/
    setData(data: string): void;
    /*EARLY-OK*/
    subscribe(callback: (arg0: string) => void): (arg0: string) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: string) => void): boolean;
}
export class ObservableUIRawMessage {
    /*EARLY-OK*/
    constructor(data: UIRawMessage, options?: ObservableOptions);
    /*EARLY-OK*/
    getData(): UIRawMessage;
    /*EARLY-OK*/
    setData(data: UIRawMessage): void;
    /*EARLY-OK*/
    subscribe(callback: (arg0: UIRawMessage) => void): (arg0: UIRawMessage) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: UIRawMessage) => void): boolean;
}
export class UIManager {
    private constructor();
    /*NO-READONLY*/
    closeAllForms(player: minecraftserver.Player): void;
}
export interface ButtonOptions {
    disabled?: boolean | ObservableBoolean;
    imageDetails?: ImageDetails;
    tooltip?: ObservableString | ObservableUIRawMessage | string | UIRawMessage;
    visible?: boolean | ObservableBoolean;
}
export interface DividerOptions {
    visible?: boolean | ObservableBoolean;
}
export interface DropdownItemData {
    description?: ObservableString | ObservableUIRawMessage | string | UIRawMessage;
    label: ObservableString | ObservableUIRawMessage | string | UIRawMessage;
    value: number;
}
export interface DropdownOptions {
    description?: ObservableString | ObservableUIRawMessage | string | UIRawMessage;
    disabled?: boolean | ObservableBoolean;
    tooltip?: ObservableString | ObservableUIRawMessage | string | UIRawMessage;
    visible?: boolean | ObservableBoolean;
}
export interface ImageDetails {
    imagePackId: ObservableString | string;
    imageSrc: ObservableString | string;
}
export interface ImageOptions {
    onClick?: () => void;
    tooltip?: ObservableString | ObservableUIRawMessage | string | UIRawMessage;
    visible?: boolean | ObservableBoolean;
    width?: number | ObservableNumber;
}
export interface MessageBoxButtonOptions {
    imageDetails?: ImageDetails;
    tooltip?: ObservableString | ObservableUIRawMessage | string | UIRawMessage;
}
export interface MessageBoxResult {
    closeReason: DataDrivenScreenClosedReason;
    selection?: number;
}
export interface ModalFormDataDropdownOptions {
    defaultValueIndex?: number;
    tooltip?: minecraftserver.RawMessage | string;
}
export interface ModalFormDataSliderOptions {
    defaultValue?: number;
    tooltip?: minecraftserver.RawMessage | string;
    valueStep?: number;
}
export interface ModalFormDataTextFieldOptions {
    defaultValue?: minecraftserver.RawMessage | string;
    tooltip?: minecraftserver.RawMessage | string;
}
export interface ModalFormDataToggleOptions {
    defaultValue?: boolean;
    tooltip?: minecraftserver.RawMessage | string;
}
export interface ObservableOptions {
    clientWritable: boolean;
}
export interface SliderOptions {
    description?: ObservableString | ObservableUIRawMessage | string | UIRawMessage;
    disabled?: boolean | ObservableBoolean;
    fixedFormatDigits?: number | ObservableNumber;
    step?: number | ObservableNumber;
    tooltip?: ObservableString | ObservableUIRawMessage | string | UIRawMessage;
    visible?: boolean | ObservableBoolean;
}
export interface SpacingOptions {
    visible?: boolean | ObservableBoolean;
}
export interface TextFieldOptions {
    description?: ObservableString | ObservableUIRawMessage | string | UIRawMessage;
    disabled?: boolean | ObservableBoolean;
    tooltip?: ObservableString | ObservableUIRawMessage | string | UIRawMessage;
    visible?: boolean | ObservableBoolean;
}
export interface TextOptions {
    tooltip?: ObservableString | ObservableUIRawMessage | string | UIRawMessage;
    visible?: boolean | ObservableBoolean;
}
export interface ToggleOptions {
    description?: ObservableString | ObservableUIRawMessage | string | UIRawMessage;
    disabled?: boolean | ObservableBoolean;
    tooltip?: ObservableString | ObservableUIRawMessage | string | UIRawMessage;
    visible?: boolean | ObservableBoolean;
}
export interface UIRawMessage {
    rawtext?: UIRawMessage[];
    text?: string;
    translate?: string;
    with?: string[] | UIRawMessage;
}
export class FormRejectError extends Error {
    private constructor();
    readonly reason: FormRejectReason;
}
export class FormVisibilityError extends Error {
    private constructor();
    readonly formId: string;
    readonly reason: FormVisibilityErrorReason;
}
export class InvalidFormError extends Error {
    private constructor();
    readonly formId: string;
}
export class InvalidFormModificationError extends Error {
    private constructor();
    readonly formId: string;
}
export class InvalidObservableError extends Error {
    private constructor();
}
export class PlayerLeftError extends Error {
    private constructor();
    readonly formId: string;
}
export const uiManager: UIManager;