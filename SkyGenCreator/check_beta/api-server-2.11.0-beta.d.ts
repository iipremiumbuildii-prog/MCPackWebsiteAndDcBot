// Type definitions for Minecraft Bedrock Edition script APIs
// Project: https://docs.microsoft.com/minecraft/creator/
// Definitions by: Jake Shirley <https://github.com/JakeShirley>
//                 Mike Ammerlaan <https://github.com/mammerla>
/* *****************************************************************************
   Copyright (c) Microsoft Corporation.
   ***************************************************************************** */
import * as minecraftcommon from '@minecraft/common';
import type * as minecraftvanilladata from '@minecraft/vanilla-data';
export enum AimAssistTargetMode {
    Angle = 'Angle',
    Distance = 'Distance',
}
export enum BlockComponentTypes {
    DynamicProperties = 'minecraft:dynamic_properties',
    FluidContainer = 'minecraft:fluid_container',
    Instrument = 'minecraft:instrument_sound',
    Inventory = 'minecraft:inventory',
    MapColor = 'minecraft:map_color',
    Movable = 'minecraft:movable',
    Piston = 'minecraft:piston',
    PrecipitationInteractions = 'minecraft:precipitation_interactions',
    RecordPlayer = 'minecraft:record_player',
    RedstoneProducer = 'minecraft:redstone_producer',
    Sign = 'minecraft:sign',
}
export enum BlockPistonState {
    Expanded = 'Expanded',
    Expanding = 'Expanding',
    Retracted = 'Retracted',
    Retracting = 'Retracting',
}
export enum BlockVolumeIntersection {
    Disjoint = 0,
    Contains = 1,
    Intersects = 2,
}
export enum BookErrorReason {
    ExceedsMaxPageLength = 'ExceedsMaxPageLength',
    ExceedsMaxPages = 'ExceedsMaxPages',
    ExceedsTitleLength = 'ExceedsTitleLength',
}
export enum ButtonState {
    Pressed = 'Pressed',
    Released = 'Released',
}
export enum CameraShakeType {
    Positional = 'Positional',
    Rotational = 'Rotational',
}
export enum CloneMode {
    Copy = 0,
    ForceCopy = 1,
    Move = 2,
}
export enum CommandPermissionLevel {
    Any = 0,
    GameDirectors = 1,
    Admin = 2,
    Host = 3,
    Owner = 4,
}
export enum ContainerRulesErrorReason {
    BannedItem = 'BannedItem',
    NestedStorageItem = 'NestedStorageItem',
    NotAllowedItem = 'NotAllowedItem',
    OverWeightLimit = 'OverWeightLimit',
    ZeroWeightItem = 'ZeroWeightItem',
}
export enum ControlScheme {
    CameraRelative = 'CameraRelative',
    CameraRelativeStrafe = 'CameraRelativeStrafe',
    LockedPlayerRelativeStrafe = 'LockedPlayerRelativeStrafe',
    PlayerRelative = 'PlayerRelative',
    PlayerRelativeStrafe = 'PlayerRelativeStrafe',
}
export enum CustomCommandErrorReason {
    AlreadyRegistered = 'AlreadyRegistered',
    EnumDependencyMissing = 'EnumDependencyMissing',
    NamespaceMismatch = 'NamespaceMismatch',
    ParameterLimit = 'ParameterLimit',
    RegistryInvalid = 'RegistryInvalid',
    RegistryReadOnly = 'RegistryReadOnly',
    UnexpectedEnumName = 'UnexpectedEnumName',
}
export enum CustomCommandParamType {
    BlockType = 'BlockType',
    Boolean = 'Boolean',
    EntitySelector = 'EntitySelector',
    EntityType = 'EntityType',
    Enum = 'Enum',
    Float = 'Float',
    Integer = 'Integer',
    ItemType = 'ItemType',
    Location = 'Location',
    PlayerSelector = 'PlayerSelector',
    String = 'String',
}
export enum CustomCommandSource {
    Block = 'Block',
    Entity = 'Entity',
    NPCDialogue = 'NPCDialogue',
    Server = 'Server',
}
export enum CustomCommandStatus {
    Success = 0,
    Failure = 1,
}
export enum CustomComponentNameErrorReason {
    NoNamespace = 1,
    DisallowedNamespace = 2,
}
export enum Difficulty {
    Easy = 'Easy',
    Hard = 'Hard',
    Normal = 'Normal',
    Peaceful = 'Peaceful',
}
export enum Direction {
    Down = 'Down',
    East = 'East',
    North = 'North',
    South = 'South',
    Up = 'Up',
    West = 'West',
}
export enum DisplaySlotId {
    BelowName = 'BelowName',
    List = 'List',
    Sidebar = 'Sidebar',
}
export enum DyeColor {
    Black = 'Black',
    Blue = 'Blue',
    Brown = 'Brown',
    Cyan = 'Cyan',
    Gray = 'Gray',
    Green = 'Green',
    LightBlue = 'LightBlue',
    Lime = 'Lime',
    Magenta = 'Magenta',
    Orange = 'Orange',
    Pink = 'Pink',
    Purple = 'Purple',
    Red = 'Red',
    Silver = 'Silver',
    White = 'White',
    Yellow = 'Yellow',
}
export enum EasingType {
    InBack = 'InBack',
    InBounce = 'InBounce',
    InCirc = 'InCirc',
    InCubic = 'InCubic',
    InElastic = 'InElastic',
    InExpo = 'InExpo',
    InOutBack = 'InOutBack',
    InOutBounce = 'InOutBounce',
    InOutCirc = 'InOutCirc',
    InOutCubic = 'InOutCubic',
    InOutElastic = 'InOutElastic',
    InOutExpo = 'InOutExpo',
    InOutQuad = 'InOutQuad',
    InOutQuart = 'InOutQuart',
    InOutQuint = 'InOutQuint',
    InOutSine = 'InOutSine',
    InQuad = 'InQuad',
    InQuart = 'InQuart',
    InQuint = 'InQuint',
    InSine = 'InSine',
    Linear = 'Linear',
    OutBack = 'OutBack',
    OutBounce = 'OutBounce',
    OutCirc = 'OutCirc',
    OutCubic = 'OutCubic',
    OutElastic = 'OutElastic',
    OutExpo = 'OutExpo',
    OutQuad = 'OutQuad',
    OutQuart = 'OutQuart',
    OutQuint = 'OutQuint',
    OutSine = 'OutSine',
    Spring = 'Spring',
}
export enum EnchantmentSlot {
    ArmorFeet = 'ArmorFeet',
    ArmorHead = 'ArmorHead',
    ArmorLegs = 'ArmorLegs',
    ArmorTorso = 'ArmorTorso',
    Axe = 'Axe',
    Bow = 'Bow',
    CarrotStick = 'CarrotStick',
    CosmeticHead = 'CosmeticHead',
    Crossbow = 'Crossbow',
    Elytra = 'Elytra',
    FishingRod = 'FishingRod',
    Flintsteel = 'Flintsteel',
    Hoe = 'Hoe',
    MeleeSpear = 'MeleeSpear',
    Pickaxe = 'Pickaxe',
    Shears = 'Shears',
    Shield = 'Shield',
    Shovel = 'Shovel',
    Spear = 'Spear',
    Sword = 'Sword',
}
export enum EntityAttachPoint {
    Body = 'Body',
    BreathingPoint = 'BreathingPoint',
    DropAttachPoint = 'DropAttachPoint',
    ExplosionPoint = 'ExplosionPoint',
    Eyes = 'Eyes',
    Feet = 'Feet',
    Head = 'Head',
    Mouth = 'Mouth',
    WeaponAttachPoint = 'WeaponAttachPoint',
}
export enum EntityComponentTypes {
    AddRider = 'minecraft:addrider',
    Ageable = 'minecraft:ageable',
    Breathable = 'minecraft:breathable',
    CanClimb = 'minecraft:can_climb',
    CanFly = 'minecraft:can_fly',
    CanPowerJump = 'minecraft:can_power_jump',
    Color = 'minecraft:color',
    Color2 = 'minecraft:color2',
    CursorInventory = 'minecraft:cursor_inventory',
    EnderInventory = 'minecraft:ender_inventory',
    Equippable = 'minecraft:equippable',
    FireImmune = 'minecraft:fire_immune',
    FloatsInLiquid = 'minecraft:floats_in_liquid',
    FlyingSpeed = 'minecraft:flying_speed',
    FrictionModifier = 'minecraft:friction_modifier',
    Healable = 'minecraft:healable',
    Health = 'minecraft:health',
    Inventory = 'minecraft:inventory',
    IsBaby = 'minecraft:is_baby',
    IsCharged = 'minecraft:is_charged',
    IsChested = 'minecraft:is_chested',
    IsDyeable = 'minecraft:is_dyeable',
    IsHiddenWhenInvisible = 'minecraft:is_hidden_when_invisible',
    IsIgnited = 'minecraft:is_ignited',
    IsIllagerCaptain = 'minecraft:is_illager_captain',
    IsSaddled = 'minecraft:is_saddled',
    IsShaking = 'minecraft:is_shaking',
    IsSheared = 'minecraft:is_sheared',
    IsStackable = 'minecraft:is_stackable',
    IsStunned = 'minecraft:is_stunned',
    IsTamed = 'minecraft:is_tamed',
    Item = 'minecraft:item',
    LavaMovement = 'minecraft:lava_movement',
    Leashable = 'minecraft:leashable',
    MarkVariant = 'minecraft:mark_variant',
    Movement = 'minecraft:movement',
    MovementAmphibious = 'minecraft:movement.amphibious',
    MovementBasic = 'minecraft:movement.basic',
    MovementFly = 'minecraft:movement.fly',
    MovementGeneric = 'minecraft:movement.generic',
    MovementGlide = 'minecraft:movement.glide',
    MovementHover = 'minecraft:movement.hover',
    MovementJump = 'minecraft:movement.jump',
    MovementSkip = 'minecraft:movement.skip',
    MovementSway = 'minecraft:movement.sway',
    NavigationClimb = 'minecraft:navigation.climb',
    NavigationFloat = 'minecraft:navigation.float',
    NavigationFly = 'minecraft:navigation.fly',
    NavigationGeneric = 'minecraft:navigation.generic',
    NavigationHover = 'minecraft:navigation.hover',
    NavigationWalk = 'minecraft:navigation.walk',
    Npc = 'minecraft:npc',
    OnFire = 'minecraft:onfire',
    Exhaustion = 'minecraft:player.exhaustion',
    Hunger = 'minecraft:player.hunger',
    Saturation = 'minecraft:player.saturation',
    Projectile = 'minecraft:projectile',
    PushThrough = 'minecraft:push_through',
    Rideable = 'minecraft:rideable',
    Riding = 'minecraft:riding',
    Scale = 'minecraft:scale',
    SkinId = 'minecraft:skin_id',
    Strength = 'minecraft:strength',
    Tameable = 'minecraft:tameable',
    TameMount = 'minecraft:tamemount',
    TypeFamily = 'minecraft:type_family',
    UnderwaterMovement = 'minecraft:underwater_movement',
    Variant = 'minecraft:variant',
    WantsJockey = 'minecraft:wants_jockey',
}
export enum EntityDamageCause {
    anvil = 'anvil',
    blockExplosion = 'blockExplosion',
    campfire = 'campfire',
    charging = 'charging',
    contact = 'contact',
    drowning = 'drowning',
    entityAttack = 'entityAttack',
    entityExplosion = 'entityExplosion',
    fall = 'fall',
    fallingBlock = 'fallingBlock',
    fire = 'fire',
    fireTick = 'fireTick',
    fireworks = 'fireworks',
    flyIntoWall = 'flyIntoWall',
    freezing = 'freezing',
    lava = 'lava',
    lightning = 'lightning',
    maceSmash = 'maceSmash',
    magic = 'magic',
    magma = 'magma',
    none = 'none',
    override = 'override',
    piston = 'piston',
    projectile = 'projectile',
    ramAttack = 'ramAttack',
    selfDestruct = 'selfDestruct',
    sonicBoom = 'sonicBoom',
    soulCampfire = 'soulCampfire',
    stalactite = 'stalactite',
    stalagmite = 'stalagmite',
    starve = 'starve',
    suffocation = 'suffocation',
    temperature = 'temperature',
    thorns = 'thorns',
    'void' = 'void',
    wither = 'wither',
}
export enum EntityHealCause {
    Heal = 'Heal',
    Regeneration = 'Regeneration',
    SelfHeal = 'SelfHeal',
    TotemOfUndying = 'TotemOfUndying',
}
export enum EntityInitializationCause {
    Born = 'Born',
    Event = 'Event',
    Loaded = 'Loaded',
    Spawned = 'Spawned',
    Transformed = 'Transformed',
}
export enum EntitySwingSource {
    Attack = 'Attack',
    Build = 'Build',
    DropItem = 'DropItem',
    Event = 'Event',
    Interact = 'Interact',
    Mine = 'Mine',
    None = 'None',
    ThrowItem = 'ThrowItem',
    UseItem = 'UseItem',
}
export enum EquipmentSlot {
    Body = 'Body',
    Chest = 'Chest',
    Feet = 'Feet',
    Head = 'Head',
    Legs = 'Legs',
    Mainhand = 'Mainhand',
    Offhand = 'Offhand',
}
export enum FluidType {
    Lava = 'Lava',
    Potion = 'Potion',
    PowderSnow = 'PowderSnow',
    Water = 'Water',
}
export enum GameMode {
    Adventure = 'Adventure',
    Creative = 'Creative',
    Spectator = 'Spectator',
    Survival = 'Survival',
}
export enum GameRule {
    CommandBlockOutput = 'commandBlockOutput',
    CommandBlocksEnabled = 'commandBlocksEnabled',
    DoDayLightCycle = 'doDayLightCycle',
    DoEntityDrops = 'doEntityDrops',
    DoFireTick = 'doFireTick',
    DoImmediateRespawn = 'doImmediateRespawn',
    DoInsomnia = 'doInsomnia',
    DoLimitedCrafting = 'doLimitedCrafting',
    DoMobLoot = 'doMobLoot',
    DoMobSpawning = 'doMobSpawning',
    DoTileDrops = 'doTileDrops',
    DoWeatherCycle = 'doWeatherCycle',
    DrowningDamage = 'drowningDamage',
    FallDamage = 'fallDamage',
    FireDamage = 'fireDamage',
    FreezeDamage = 'freezeDamage',
    FunctionCommandLimit = 'functionCommandLimit',
    KeepInventory = 'keepInventory',
    MaxCommandChainLength = 'maxCommandChainLength',
    MobGriefing = 'mobGriefing',
    NaturalRegeneration = 'naturalRegeneration',
    PlayersSleepingPercentage = 'playersSleepingPercentage',
    PlayerWaypoints = 'playerWaypoints',
    ProjectilesCanBreakBlocks = 'projectilesCanBreakBlocks',
    Pvp = 'pvp',
    RandomTickSpeed = 'randomTickSpeed',
    RecipesUnlock = 'recipesUnlock',
    RespawnBlocksExplode = 'respawnBlocksExplode',
    SendCommandFeedback = 'sendCommandFeedback',
    ShowBorderEffect = 'showBorderEffect',
    ShowCoordinates = 'showCoordinates',
    ShowDaysPlayed = 'showDaysPlayed',
    ShowDeathMessages = 'showDeathMessages',
    ShowRecipeMessages = 'showRecipeMessages',
    ShowTags = 'showTags',
    SpawnRadius = 'spawnRadius',
    TntExplodes = 'tntExplodes',
    TntExplosionDropDecay = 'tntExplosionDropDecay',
}
export enum GraphicsMode {
    Deferred = 'Deferred',
    Fancy = 'Fancy',
    RayTraced = 'RayTraced',
    Simple = 'Simple',
}
export enum HeldItemOption {
    AnyItem = 'AnyItem',
    NoItem = 'NoItem',
}
export enum HudElement {
    PaperDoll = 0,
    Armor = 1,
    ToolTips = 2,
    TouchControls = 3,
    Crosshair = 4,
    Hotbar = 5,
    Health = 6,
    ProgressBar = 7,
    Hunger = 8,
    AirBubbles = 9,
    HorseHealth = 10,
    StatusEffects = 11,
    ItemText = 12,
}
export enum HudVisibility {
    Hide = 0,
    Reset = 1,
}
export enum InputButton {
    Jump = 'Jump',
    Sneak = 'Sneak',
}
export enum InputMode {
    Gamepad = 'Gamepad',
    KeyboardAndMouse = 'KeyboardAndMouse',
    MotionController = 'MotionController',
    Touch = 'Touch',
}
export enum InputPermissionCategory {
    Camera = 1,
    Movement = 2,
    LateralMovement = 4,
    Sneak = 5,
    Jump = 6,
    Mount = 7,
    Dismount = 8,
    MoveForward = 9,
    MoveBackward = 10,
    MoveLeft = 11,
    MoveRight = 12,
}
export enum ItemComponentTypes {
    BlockDynamicProperties = 'minecraft:block_actor_dynamic_properties',
    Book = 'minecraft:book',
    Compostable = 'minecraft:compostable',
    Cooldown = 'minecraft:cooldown',
    Durability = 'minecraft:durability',
    Dyeable = 'minecraft:dyeable',
    Enchantable = 'minecraft:enchantable',
    Food = 'minecraft:food',
    Inventory = 'minecraft:inventory',
    Potion = 'minecraft:potion',
}
export enum ItemLockMode {
    inventory = 'inventory',
    none = 'none',
    slot = 'slot',
}
export enum LiquidSettings {
    ApplyWaterlogging = 'ApplyWaterlogging',
    IgnoreWaterlogging = 'IgnoreWaterlogging',
}
export enum LiquidType {
    Water = 'Water',
}
export enum LocatorBarErrorReason {
    WaypointAlreadyExists = 'WaypointAlreadyExists',
    WaypointLimitExceeded = 'WaypointLimitExceeded',
    WaypointNotFound = 'WaypointNotFound',
}
export enum MemoryTier {
    SuperLow = 0,
    Low = 1,
    Mid = 2,
    High = 3,
    SuperHigh = 4,
}
export enum MoonPhase {
    FullMoon = 0,
    WaningGibbous = 1,
    FirstQuarter = 2,
    WaningCrescent = 3,
    NewMoon = 4,
    WaxingCrescent = 5,
    LastQuarter = 6,
    WaxingGibbous = 7,
}
export enum MovementType {
    Immovable = 'Immovable',
    Popped = 'Popped',
    Push = 'Push',
    PushPull = 'PushPull',
}
export enum NamespaceNameErrorReason {
    DisallowedNamespace = 'DisallowedNamespace',
    NoNamespace = 'NoNamespace',
}
export enum ObjectiveSortOrder {
    Ascending = 0,
    Descending = 1,
}
export enum PaletteColor {
    White = 0,
    Orange = 1,
    Magenta = 2,
    LightBlue = 3,
    Yellow = 4,
    Lime = 5,
    Pink = 6,
    Gray = 7,
    Silver = 8,
    Cyan = 9,
    Purple = 10,
    Blue = 11,
    Brown = 12,
    Green = 13,
    Red = 14,
    Black = 15,
}
export enum PlatformType {
    Console = 'Console',
    Desktop = 'Desktop',
    Mobile = 'Mobile',
}
export enum PlayerInventoryType {
    Hotbar = 'Hotbar',
    Inventory = 'Inventory',
}
export enum PlayerPermissionLevel {
    Visitor = 0,
    Member = 1,
    Operator = 2,
    Custom = 3,
}
export enum PlayerSplitScreenSlot {
    First = 'First',
    Fourth = 'Fourth',
    Second = 'Second',
    Third = 'Third',
}
export enum PlayerWaypointsMode {
    Everyone = 'Everyone',
    Off = 'Off',
}
export enum PoiBlockOccupancyFilter {
    Any = 'Any',
    Full = 'Full',
    HasVacancy = 'HasVacancy',
}
export enum ScoreboardIdentityType {
    Entity = 'Entity',
    FakePlayer = 'FakePlayer',
    Player = 'Player',
}
export enum ScriptEventSource {
    Block = 'Block',
    Entity = 'Entity',
    NPCDialogue = 'NPCDialogue',
    Server = 'Server',
}
export enum SignSide {
    Back = 'Back',
    Front = 'Front',
}
export enum StickyType {
    None = 'None',
    Same = 'Same',
}
export enum StructureAnimationMode {
    Blocks = 'Blocks',
    Layers = 'Layers',
    None = 'None',
}
export enum StructureMirrorAxis {
    None = 'None',
    X = 'X',
    XZ = 'XZ',
    Z = 'Z',
}
export enum StructureRotation {
    None = 'None',
    Rotate180 = 'Rotate180',
    Rotate270 = 'Rotate270',
    Rotate90 = 'Rotate90',
}
export enum StructureSaveMode {
    Memory = 'Memory',
    World = 'World',
}
export enum TickingAreaErrorReason {
    IdentifierAlreadyExists = 'IdentifierAlreadyExists',
    OverChunkLimit = 'OverChunkLimit',
    SideLengthExceeded = 'SideLengthExceeded',
    UnknownIdentifier = 'UnknownIdentifier',
}
export enum TimeOfDay {
    Day = 1000,
    Noon = 6000,
    Sunset = 12000,
    Night = 13000,
    Midnight = 18000,
    Sunrise = 23000,
}
export enum TintMethod {
    BirchFoliage = 'BirchFoliage',
    DefaultFoliage = 'DefaultFoliage',
    DryFoliage = 'DryFoliage',
    EvergreenFoliage = 'EvergreenFoliage',
    Grass = 'Grass',
    None = 'None',
    Water = 'Water',
}
export enum WatchdogTerminateReason {
    Hang = 'Hang',
    StackOverflow = 'StackOverflow',
}
export enum WaypointTexture {
    Circle = 'minecraft:circle',
    SmallSquare = 'minecraft:small_square',
    SmallStar = 'minecraft:small_star',
    Square = 'minecraft:square',
}
export enum WeatherType {
    Clear = 'Clear',
    Rain = 'Rain',
    Thunder = 'Thunder',
}
export type BlockComponentReturnType<T extends string> = T extends keyof BlockComponentTypeMap
    ? BlockComponentTypeMap[T]
    : BlockCustomComponentInstance;
export type BlockComponentTypeMap = {
    dynamic_properties: BlockDynamicPropertiesComponent;
    fluid_container: BlockFluidContainerComponent;
    instrument_sound: BlockInstrumentComponent;
    inventory: BlockInventoryComponent;
    map_color: BlockMapColorComponent;
    'minecraft:dynamic_properties': BlockDynamicPropertiesComponent;
    'minecraft:fluid_container': BlockFluidContainerComponent;
    'minecraft:instrument_sound': BlockInstrumentComponent;
    'minecraft:inventory': BlockInventoryComponent;
    'minecraft:map_color': BlockMapColorComponent;
    'minecraft:movable': BlockMovableComponent;
    'minecraft:piston': BlockPistonComponent;
    'minecraft:precipitation_interactions': BlockPrecipitationInteractionsComponent;
    'minecraft:record_player': BlockRecordPlayerComponent;
    'minecraft:redstone_producer': BlockRedstoneProducerComponent;
    'minecraft:sign': BlockSignComponent;
    movable: BlockMovableComponent;
    piston: BlockPistonComponent;
    precipitation_interactions: BlockPrecipitationInteractionsComponent;
    record_player: BlockRecordPlayerComponent;
    redstone_producer: BlockRedstoneProducerComponent;
    sign: BlockSignComponent;
};
export type BlockStateArg<T> = T extends `${minecraftvanilladata.MinecraftBlockTypes}`
    ? T extends keyof minecraftvanilladata.BlockStateMapping
        ? minecraftvanilladata.BlockStateMapping[T]
        : never
    : Record<string, boolean | number | string>;
export type EntityComponentReturnType<T extends string> = T extends keyof EntityComponentTypeMap
    ? EntityComponentTypeMap[T]
    : EntityComponent;
export type EntityComponentTypeMap = {
    addrider: EntityAddRiderComponent;
    ageable: EntityAgeableComponent;
    breathable: EntityBreathableComponent;
    can_climb: EntityCanClimbComponent;
    can_fly: EntityCanFlyComponent;
    can_power_jump: EntityCanPowerJumpComponent;
    color: EntityColorComponent;
    color2: EntityColor2Component;
    cursor_inventory: PlayerCursorInventoryComponent;
    ender_inventory: EntityEnderInventoryComponent;
    equippable: EntityEquippableComponent;
    fire_immune: EntityFireImmuneComponent;
    floats_in_liquid: EntityFloatsInLiquidComponent;
    flying_speed: EntityFlyingSpeedComponent;
    friction_modifier: EntityFrictionModifierComponent;
    healable: EntityHealableComponent;
    health: EntityHealthComponent;
    inventory: EntityInventoryComponent;
    is_baby: EntityIsBabyComponent;
    is_charged: EntityIsChargedComponent;
    is_chested: EntityIsChestedComponent;
    is_dyeable: EntityIsDyeableComponent;
    is_hidden_when_invisible: EntityIsHiddenWhenInvisibleComponent;
    is_ignited: EntityIsIgnitedComponent;
    is_illager_captain: EntityIsIllagerCaptainComponent;
    is_saddled: EntityIsSaddledComponent;
    is_shaking: EntityIsShakingComponent;
    is_sheared: EntityIsShearedComponent;
    is_stackable: EntityIsStackableComponent;
    is_stunned: EntityIsStunnedComponent;
    is_tamed: EntityIsTamedComponent;
    item: EntityItemComponent;
    lava_movement: EntityLavaMovementComponent;
    leashable: EntityLeashableComponent;
    mark_variant: EntityMarkVariantComponent;
    'minecraft:addrider': EntityAddRiderComponent;
    'minecraft:ageable': EntityAgeableComponent;
    'minecraft:breathable': EntityBreathableComponent;
    'minecraft:can_climb': EntityCanClimbComponent;
    'minecraft:can_fly': EntityCanFlyComponent;
    'minecraft:can_power_jump': EntityCanPowerJumpComponent;
    'minecraft:color': EntityColorComponent;
    'minecraft:color2': EntityColor2Component;
    'minecraft:cursor_inventory': PlayerCursorInventoryComponent;
    'minecraft:ender_inventory': EntityEnderInventoryComponent;
    'minecraft:equippable': EntityEquippableComponent;
    'minecraft:fire_immune': EntityFireImmuneComponent;
    'minecraft:floats_in_liquid': EntityFloatsInLiquidComponent;
    'minecraft:flying_speed': EntityFlyingSpeedComponent;
    'minecraft:friction_modifier': EntityFrictionModifierComponent;
    'minecraft:healable': EntityHealableComponent;
    'minecraft:health': EntityHealthComponent;
    'minecraft:inventory': EntityInventoryComponent;
    'minecraft:is_baby': EntityIsBabyComponent;
    'minecraft:is_charged': EntityIsChargedComponent;
    'minecraft:is_chested': EntityIsChestedComponent;
    'minecraft:is_dyeable': EntityIsDyeableComponent;
    'minecraft:is_hidden_when_invisible': EntityIsHiddenWhenInvisibleComponent;
    'minecraft:is_ignited': EntityIsIgnitedComponent;
    'minecraft:is_illager_captain': EntityIsIllagerCaptainComponent;
    'minecraft:is_saddled': EntityIsSaddledComponent;
    'minecraft:is_shaking': EntityIsShakingComponent;
    'minecraft:is_sheared': EntityIsShearedComponent;
    'minecraft:is_stackable': EntityIsStackableComponent;
    'minecraft:is_stunned': EntityIsStunnedComponent;
    'minecraft:is_tamed': EntityIsTamedComponent;
    'minecraft:item': EntityItemComponent;
    'minecraft:lava_movement': EntityLavaMovementComponent;
    'minecraft:leashable': EntityLeashableComponent;
    'minecraft:mark_variant': EntityMarkVariantComponent;
    'minecraft:movement': EntityMovementComponent;
    'minecraft:movement.amphibious': EntityMovementAmphibiousComponent;
    'minecraft:movement.basic': EntityMovementBasicComponent;
    'minecraft:movement.fly': EntityMovementFlyComponent;
    'minecraft:movement.generic': EntityMovementGenericComponent;
    'minecraft:movement.glide': EntityMovementGlideComponent;
    'minecraft:movement.hover': EntityMovementHoverComponent;
    'minecraft:movement.jump': EntityMovementJumpComponent;
    'minecraft:movement.skip': EntityMovementSkipComponent;
    'minecraft:movement.sway': EntityMovementSwayComponent;
    'minecraft:navigation.climb': EntityNavigationClimbComponent;
    'minecraft:navigation.float': EntityNavigationFloatComponent;
    'minecraft:navigation.fly': EntityNavigationFlyComponent;
    'minecraft:navigation.generic': EntityNavigationGenericComponent;
    'minecraft:navigation.hover': EntityNavigationHoverComponent;
    'minecraft:navigation.walk': EntityNavigationWalkComponent;
    'minecraft:npc': EntityNpcComponent;
    'minecraft:onfire': EntityOnFireComponent;
    'minecraft:player.exhaustion': EntityExhaustionComponent;
    'minecraft:player.hunger': EntityHungerComponent;
    'minecraft:player.saturation': EntitySaturationComponent;
    'minecraft:projectile': EntityProjectileComponent;
    'minecraft:push_through': EntityPushThroughComponent;
    'minecraft:rideable': EntityRideableComponent;
    'minecraft:riding': EntityRidingComponent;
    'minecraft:scale': EntityScaleComponent;
    'minecraft:skin_id': EntitySkinIdComponent;
    'minecraft:strength': EntityStrengthComponent;
    'minecraft:tameable': EntityTameableComponent;
    'minecraft:tamemount': EntityTameMountComponent;
    'minecraft:type_family': EntityTypeFamilyComponent;
    'minecraft:underwater_movement': EntityUnderwaterMovementComponent;
    'minecraft:variant': EntityVariantComponent;
    'minecraft:wants_jockey': EntityWantsJockeyComponent;
    movement: EntityMovementComponent;
    'movement.amphibious': EntityMovementAmphibiousComponent;
    'movement.basic': EntityMovementBasicComponent;
    'movement.fly': EntityMovementFlyComponent;
    'movement.generic': EntityMovementGenericComponent;
    'movement.glide': EntityMovementGlideComponent;
    'movement.hover': EntityMovementHoverComponent;
    'movement.jump': EntityMovementJumpComponent;
    'movement.skip': EntityMovementSkipComponent;
    'movement.sway': EntityMovementSwayComponent;
    'navigation.climb': EntityNavigationClimbComponent;
    'navigation.float': EntityNavigationFloatComponent;
    'navigation.fly': EntityNavigationFlyComponent;
    'navigation.generic': EntityNavigationGenericComponent;
    'navigation.hover': EntityNavigationHoverComponent;
    'navigation.walk': EntityNavigationWalkComponent;
    npc: EntityNpcComponent;
    onfire: EntityOnFireComponent;
    'player.exhaustion': EntityExhaustionComponent;
    'player.hunger': EntityHungerComponent;
    'player.saturation': EntitySaturationComponent;
    projectile: EntityProjectileComponent;
    push_through: EntityPushThroughComponent;
    rideable: EntityRideableComponent;
    riding: EntityRidingComponent;
    scale: EntityScaleComponent;
    skin_id: EntitySkinIdComponent;
    strength: EntityStrengthComponent;
    tameable: EntityTameableComponent;
    tamemount: EntityTameMountComponent;
    type_family: EntityTypeFamilyComponent;
    underwater_movement: EntityUnderwaterMovementComponent;
    variant: EntityVariantComponent;
    wants_jockey: EntityWantsJockeyComponent;
};
export type EntityIdentifierType<T> = [T] extends [never]
    ? VanillaEntityIdentifier
    : T extends string
      ? VanillaEntityIdentifier | T
      : never;
export type ItemComponentReturnType<T extends string> = T extends keyof ItemComponentTypeMap
    ? ItemComponentTypeMap[T]
    : ItemCustomComponentInstance;
export type ItemComponentTypeMap = {
    block_actor_dynamic_properties: ItemBlockDynamicPropertiesComponent;
    book: ItemBookComponent;
    compostable: ItemCompostableComponent;
    cooldown: ItemCooldownComponent;
    durability: ItemDurabilityComponent;
    dyeable: ItemDyeableComponent;
    enchantable: ItemEnchantableComponent;
    food: ItemFoodComponent;
    inventory: ItemInventoryComponent;
    'minecraft:block_actor_dynamic_properties': ItemBlockDynamicPropertiesComponent;
    'minecraft:book': ItemBookComponent;
    'minecraft:compostable': ItemCompostableComponent;
    'minecraft:cooldown': ItemCooldownComponent;
    'minecraft:durability': ItemDurabilityComponent;
    'minecraft:dyeable': ItemDyeableComponent;
    'minecraft:enchantable': ItemEnchantableComponent;
    'minecraft:food': ItemFoodComponent;
    'minecraft:inventory': ItemInventoryComponent;
    'minecraft:potion': ItemPotionComponent;
    potion: ItemPotionComponent;
};
export type VanillaEntityIdentifier =
    | EntityType
    | minecraftvanilladata.MinecraftEntityTypes
    | `${minecraftvanilladata.MinecraftEntityTypes}`
    | `${minecraftvanilladata.MinecraftEntityTypes}<${string}>`;
export class AimAssistCategory {
    private constructor();
    readonly defaultBlockPriority: number;
    readonly defaultEntityPriority: number;
    readonly identifier: string;
    getBlockPriorities(): Record<string, number>;
    getBlockTagPriorities(): Record<string, number>;
    getEntityPriorities(): Record<string, number>;
    getEntityTypeFamilyPriorities(): Record<string, number>;
}
export class AimAssistCategorySettings {
    defaultBlockPriority: number;
    defaultEntityPriority: number;
    readonly identifier: string;
    constructor(identifier: string);
    getBlockPriorities(): Record<string, number>;
    getBlockTagPriorities(): Record<string, number>;
    getEntityPriorities(): Record<string, number>;
    getEntityTypeFamilyPriorities(): Record<string, number>;
    /*NO-READONLY*/
    setBlockPriorities(
        blockPriorities: Record<keyof typeof minecraftvanilladata.MinecraftBlockTypes | string, number>,
    ): void;
    /*NO-READONLY*/
    setBlockTagPriorities(blockTagPriorities: Record<string, number>): void;
    /*NO-READONLY*/
    setEntityPriorities(
        entityPriorities: Record<keyof typeof minecraftvanilladata.MinecraftEntityTypes | string, number>,
    ): void;
    /*NO-READONLY*/
    setEntityTypeFamilyPriorities(entityTypeFamilyPriorities: Record<string, number>): void;
}
export class AimAssistPreset {
    private constructor();
    readonly defaultItemSettings?: string;
    readonly handSettings?: string;
    readonly identifier: string;
    getExcludedBlockTagTargets(): string[];
    getExcludedBlockTargets(): string[];
    getExcludedEntityTargets(): string[];
    getExcludedEntityTypeFamilyTargets(): string[];
    getItemSettings(): Record<string, string>;
    getLiquidTargetingItems(): string[];
}
export class AimAssistPresetSettings {
    defaultItemSettings?: string;
    handSettings?: string;
    readonly identifier: string;
    constructor(identifier: string);
    getExcludedBlockTagTargets(): string[] | undefined;
    getExcludedBlockTargets(): string[] | undefined;
    getExcludedEntityTargets(): string[] | undefined;
    getExcludedEntityTypeFamilyTargets(): string[] | undefined;
    getItemSettings(): Record<string, string>;
    getLiquidTargetingItems(): string[] | undefined;
    /*NO-READONLY*/
    setExcludedBlockTagTargets(targets?: string[]): void;
    /*NO-READONLY*/
    setExcludedBlockTargets(targets?: (keyof typeof minecraftvanilladata.MinecraftBlockTypes | string)[]): void;
    /*NO-READONLY*/
    setExcludedEntityTargets(targets?: (keyof typeof minecraftvanilladata.MinecraftEntityTypes | string)[]): void;
    /*NO-READONLY*/
    setExcludedEntityTypeFamilyTargets(targets?: string[]): void;
    /*NO-READONLY*/
    setItemSettings(itemSettings: Record<keyof typeof minecraftvanilladata.MinecraftItemTypes | string, string>): void;
    /*NO-READONLY*/
    setLiquidTargetingItems(items?: (keyof typeof minecraftvanilladata.MinecraftItemTypes | string)[]): void;
}
export class AimAssistRegistry {
    private constructor();
    static readonly DefaultCategoryId = 'minecraft:default';
    static readonly DefaultPresetId = 'minecraft:aim_assist_default';
    /*NO-READONLY*/
    addCategory(category: AimAssistCategorySettings): AimAssistCategory;
    /*NO-READONLY*/
    addPreset(preset: AimAssistPresetSettings): AimAssistPreset;
    getCategories(): AimAssistCategory[];
    /*NO-READONLY*/
    getCategory(categoryId: string): AimAssistCategory | undefined;
    /*NO-READONLY*/
    getPreset(presetId: string): AimAssistPreset | undefined;
    getPresets(): AimAssistPreset[];
}
export class BannerPattern {
    private constructor();
    readonly color: string;
    readonly pattern: string;
}
export class BiomeType {
    private constructor();
    readonly id: string;
    getTags(): string[];
    hasTags(tags: string[]): boolean;
}
export class BiomeTypes {
    private constructor();
    static get(typeName: string): BiomeType | undefined;
    static getAll(): BiomeType[];
}
export class Block {
    private constructor();
    readonly dimension: Dimension;
    readonly isAir: boolean;
    readonly isLiquid: boolean;
    readonly isSolid: boolean;
    readonly isValid: boolean;
    readonly isWaterlogged: boolean;
    readonly localizationKey: string;
    readonly location: Vector3;
    readonly permutation: BlockPermutation;
    readonly 'type': BlockType;
    readonly typeId: string;
    readonly x: number;
    readonly y: number;
    readonly z: number;
    above(steps?: number): Block | undefined;
    below(steps?: number): Block | undefined;
    bottomCenter(): Vector3;
    canBeDestroyedByLiquidSpread(liquidType: LiquidType): boolean;
    canContainLiquid(liquidType: LiquidType): boolean;
    canPlace(blockToPlace: BlockPermutation | BlockType | string, faceToPlaceOn?: Direction): boolean;
    center(): Vector3;
    east(steps?: number): Block | undefined;
    getComponent<T extends string>(componentId: T): BlockComponentReturnType<T> | undefined;
    getComponents(): BlockComponent[];
    getItemStack(amount?: number, withData?: boolean): ItemStack | undefined;
    /*NO-READONLY*/
    getLightLevel(): number;
    getMapColor(): RGBA;
    getParts(): Block[] | undefined;
    getRedstonePower(): number | undefined;
    /*NO-READONLY*/
    getSkyLightLevel(): number;
    getTags(): string[];
    hasComponent(componentId: string): boolean;
    hasTag(tag: string): boolean;
    isLiquidBlocking(liquidType: LiquidType): boolean;
    liquidCanFlowFromDirection(liquidType: LiquidType, flowDirection: Direction): boolean;
    liquidSpreadCausesSpawn(liquidType: LiquidType): boolean;
    matches(blockName: string, states?: Record<string, boolean | number | string>): boolean;
    north(steps?: number): Block | undefined;
    offset(offset: Vector3): Block | undefined;
    /*NO-READONLY*/
    setPermutation(permutation: BlockPermutation): void;
    /*NO-READONLY*/
    setType(blockType: BlockType | string): void;
    /*NO-READONLY*/
    setWaterlogged(isWaterlogged: boolean): void;
    south(steps?: number): Block | undefined;
    /*NO-READONLY*/
    trySetPermutation(permutation: BlockPermutation): boolean;
    west(steps?: number): Block | undefined;
}
export class BlockBoundingBoxUtils {
    private constructor();
    /*NO-READONLY*/
    static createValid(min: Vector3, max: Vector3): BlockBoundingBox;
    /*NO-READONLY*/
    static dilate(box: BlockBoundingBox, size: Vector3): BlockBoundingBox;
    /*NO-READONLY*/
    static equals(box: BlockBoundingBox, other: BlockBoundingBox): boolean;
    /*NO-READONLY*/
    static expand(box: BlockBoundingBox, other: BlockBoundingBox): BlockBoundingBox;
    /*NO-READONLY*/
    static getCenter(box: BlockBoundingBox): Vector3;
    /*NO-READONLY*/
    static getIntersection(box: BlockBoundingBox, other: BlockBoundingBox): BlockBoundingBox | undefined;
    /*NO-READONLY*/
    static getSpan(box: BlockBoundingBox): Vector3;
    /*NO-READONLY*/
    static intersects(box: BlockBoundingBox, other: BlockBoundingBox): boolean;
    /*NO-READONLY*/
    static isInside(box: BlockBoundingBox, pos: Vector3): boolean;
    /*NO-READONLY*/
    static isValid(box: BlockBoundingBox): boolean;
    /*NO-READONLY*/
    static translate(box: BlockBoundingBox, delta: Vector3): BlockBoundingBox;
}
export class BlockComponent extends Component {
    private constructor();
    readonly block: Block;
}
export class BlockComponentBlockBreakEvent extends BlockEvent {
    private constructor();
    readonly blockDestructionSource?: Block;
    readonly brokenBlockPermutation: BlockPermutation;
    readonly entitySource?: Entity;
}
export class BlockComponentBlockStateChangeEvent extends BlockEvent {
    private constructor();
    readonly previousPermutation: BlockPermutation;
}
export class BlockComponentEntityEvent extends BlockEvent {
    private constructor();
    readonly blockPermutation: BlockPermutation;
    readonly entitySource: Entity;
    readonly name: string;
}
export class BlockComponentEntityFallOnEvent extends BlockEvent {
    private constructor();
    readonly entity?: Entity;
    readonly fallDistance: number;
}
export class BlockComponentOnPlaceEvent extends BlockEvent {
    private constructor();
    readonly previousBlock: BlockPermutation;
}
export class BlockComponentPlayerBreakEvent extends BlockEvent {
    private constructor();
    readonly brokenBlockPermutation: BlockPermutation;
    readonly player?: Player;
}
export class BlockComponentPlayerInteractEvent extends BlockEvent {
    private constructor();
    readonly face: Direction;
    readonly faceLocation?: Vector3;
    readonly player?: Player;
}
export class BlockComponentPlayerPlaceBeforeEvent extends BlockEvent {
    private constructor();
    cancel: boolean;
    readonly face: Direction;
    permutationToPlace: BlockPermutation;
    readonly player?: Player;
}
export class BlockComponentRandomTickEvent extends BlockEvent {
    private constructor();
}
export class BlockComponentRedstoneUpdateEvent extends BlockEvent {
    private constructor();
    readonly firstUpdate: boolean;
    readonly powerLevel: number;
    readonly previousPowerLevel: number;
}
export class BlockComponentRegistry {
    private constructor();
    /*EARLY-OK*/
    registerCustomComponent(name: string, customComponent: BlockCustomComponent): void;
}
export class BlockComponentStepOffEvent extends BlockEvent {
    private constructor();
    readonly entity?: Entity;
}
export class BlockComponentStepOnEvent extends BlockEvent {
    private constructor();
    readonly entity?: Entity;
}
export class BlockComponentTickEvent extends BlockEvent {
    private constructor();
}
export class BlockContainerClosedAfterEvent extends BlockEvent {
    private constructor();
    closeSource: ContainerAccessSource;
}
export class BlockContainerClosedAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: BlockContainerClosedAfterEvent) => void,
        options?: BlockContainerAccessEventOptions,
    ): (arg0: BlockContainerClosedAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: BlockContainerClosedAfterEvent) => void): void;
}
export class BlockContainerOpenedAfterEvent extends BlockEvent {
    private constructor();
    openSource: ContainerAccessSource;
}
export class BlockContainerOpenedAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: BlockContainerOpenedAfterEvent) => void,
        options?: BlockContainerAccessEventOptions,
    ): (arg0: BlockContainerOpenedAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: BlockContainerOpenedAfterEvent) => void): void;
}
export class BlockCustomComponentInstance extends BlockComponent {
    private constructor();
    readonly customComponentParameters: CustomComponentParameters;
}
export class BlockDynamicPropertiesComponent extends BlockComponent {
    private constructor();
    static readonly componentId = 'minecraft:dynamic_properties';
    get(key: string): boolean | number | string | Vector3 | undefined;
    /*NO-READONLY*/
    set(key: string, value?: boolean | number | string | Vector3): void;
    totalByteCount(): number;
}
export class BlockEvent {
    private constructor();
    readonly block: Block;
    readonly dimension: Dimension;
}
export class BlockExplodeAfterEvent extends BlockEvent {
    private constructor();
    readonly explodedBlockPermutation: BlockPermutation;
    readonly source?: Entity;
}
export class BlockExplodeAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: BlockExplodeAfterEvent) => void): (arg0: BlockExplodeAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: BlockExplodeAfterEvent) => void): void;
}
export class BlockFluidContainerComponent extends BlockComponent {
    private constructor();
    fillLevel: number;
    fluidColor: RGBA;
    static readonly componentId = 'minecraft:fluid_container';
    /*NO-READONLY*/
    addDye(dye: ItemType): void;
    /*NO-READONLY*/
    getFluidType(): FluidType;
    /*NO-READONLY*/
    setFluidType(fluidType: FluidType): void;
    /*NO-READONLY*/
    setPotion(itemStack: ItemStack): void;
}
export class BlockInstrumentComponent extends BlockComponent {
    private constructor();
    static readonly componentId = 'minecraft:instrument_sound';
    getInstrumentName(face: Direction): string;
    /*NO-READONLY*/
    playInstrumentSound(face: Direction, soundOptions?: WorldSoundOptions): void;
}
export class BlockInventoryComponent extends BlockComponent {
    private constructor();
    readonly container?: Container;
    static readonly componentId = 'minecraft:inventory';
}
export class BlockLocationIterator implements Iterable<Vector3> {
    private constructor();
    /*NO-READONLY*/
    [Symbol.iterator](): Iterator<Vector3>;
    isValid(): boolean;
    /*NO-READONLY*/
    next(): IteratorResult<Vector3>;
}
export class BlockMapColorComponent extends BlockComponent {
    private constructor();
    readonly color: RGBA;
    readonly tintedColor: RGBA;
    readonly tintMethod: TintMethod;
    static readonly componentId = 'minecraft:map_color';
}
export class BlockMovableComponent extends BlockComponent {
    private constructor();
    readonly movementType: MovementType;
    readonly stickyType: StickyType;
    static readonly componentId = 'minecraft:movable';
}
export class BlockPermutation {
    private constructor();
    readonly localizationKey: string;
    readonly 'type': BlockType;
    canBeDestroyedByLiquidSpread(liquidType: LiquidType): boolean;
    canContainLiquid(liquidType: LiquidType): boolean;
    getAllStates(): Record<string, boolean | number | string>;
    getItemStack(amount?: number): ItemStack | undefined;
    getState<T extends keyof minecraftvanilladata.BlockStateSuperset>(
        stateName: T,
    ): minecraftvanilladata.BlockStateSuperset[T] | undefined;
    getTags(): string[];
    hasTag(tag: string): boolean;
    isLiquidBlocking(liquidType: LiquidType): boolean;
    liquidSpreadCausesSpawn(liquidType: LiquidType): boolean;
    matches<T extends string = minecraftvanilladata.MinecraftBlockTypes>(
        blockName: T,
        states?: BlockStateArg<T>,
    ): boolean;
    withState<T extends keyof minecraftvanilladata.BlockStateSuperset>(
        name: T,
        value: minecraftvanilladata.BlockStateSuperset[T],
    ): BlockPermutation;
    static resolve<T extends string = minecraftvanilladata.MinecraftBlockTypes>(
        blockName: T,
        states?: BlockStateArg<T>,
    ): BlockPermutation;
}
export class BlockPistonComponent extends BlockComponent {
    private constructor();
    readonly isMoving: boolean;
    readonly state: BlockPistonState;
    static readonly componentId = 'minecraft:piston';
    getAttachedBlocks(): Block[];
    getAttachedBlocksLocations(): Vector3[];
}
export class BlockPrecipitationInteractionsComponent extends BlockComponent {
    private constructor();
    static readonly componentId = 'minecraft:precipitation_interactions';
    accumulatesSnow(): boolean;
    isSnowLoggable(): boolean;
    obstructsRain(): boolean;
}
export class BlockRecordPlayerComponent extends BlockComponent {
    private constructor();
    static readonly componentId = 'minecraft:record_player';
    /*NO-READONLY*/
    ejectRecord(): void;
    getRecord(): ItemStack | undefined;
    isPlaying(): boolean;
    /*NO-READONLY*/
    pauseRecord(): void;
    /*NO-READONLY*/
    playRecord(): void;
    /*NO-READONLY*/
    setRecord(recordItemType?: ItemType | string, startPlaying?: boolean): void;
}
export class BlockRedstoneProducerComponent extends BlockComponent {
    private constructor();
    readonly power: number;
    static readonly componentId = 'minecraft:redstone_producer';
    getConnectedFaces(): Direction[];
    getStronglyPoweredFace(): Direction | undefined;
}
export class BlockSignComponent extends BlockComponent {
    private constructor();
    readonly isWaxed: boolean;
    static readonly componentId = 'minecraft:sign';
    getRawText(side?: SignSide): RawText | undefined;
    getText(side?: SignSide): string | undefined;
    getTextDyeColor(side?: SignSide): DyeColor | undefined;
    /*NO-READONLY*/
    setText(message: RawMessage | string, side?: SignSide): void;
    /*NO-READONLY*/
    setTextDyeColor(color?: DyeColor, side?: SignSide): void;
    /*NO-READONLY*/
    setWaxed(waxed: boolean): void;
}
export class BlockStates {
    private constructor();
    static get(stateName: string): BlockStateType | undefined;
    static getAll(): BlockStateType[];
}
export class BlockStateType {
    private constructor();
    readonly id: string;
    readonly validValues: (boolean | number | string)[];
}
export class BlockType {
    private constructor();
    readonly id: string;
    readonly localizationKey: string;
}
export class BlockTypes {
    private constructor();
    static get(typeName: string): BlockType | undefined;
    static getAll(): BlockType[];
}
export class BlockVolume extends BlockVolumeBase {
    'from': Vector3;
    to: Vector3;
    constructor(from: Vector3, to: Vector3);
    doesLocationTouchFaces(pos: Vector3): boolean;
    doesVolumeTouchFaces(other: BlockVolume): boolean;
    intersects(other: BlockVolume): BlockVolumeIntersection;
}
export class BlockVolumeBase {
    private constructor();
    getBlockLocationIterator(): BlockLocationIterator;
    getBoundingBox(): BlockBoundingBox;
    getCapacity(): number;
    getClosest(count: number, location: Vector3): Vector3[];
    getFarthest(count: number, location: Vector3): Vector3[];
    getMax(): Vector3;
    getMin(): Vector3;
    getSpan(): Vector3;
    isInside(location: Vector3): boolean;
    translate(delta: Vector3): void;
}
export class ButtonPushAfterEvent extends BlockEvent {
    private constructor();
    readonly source: Entity;
}
export class ButtonPushAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: ButtonPushAfterEvent) => void): (arg0: ButtonPushAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: ButtonPushAfterEvent) => void): void;
}
export class Camera {
    private constructor();
    readonly isValid: boolean;
    /*NO-READONLY*/
    addShake(shakeCameraOptions: CameraShakeOptions): void;
    /*NO-READONLY*/
    attachToEntity(attachCameraOptions?: CameraAttachOptions): void;
    /*NO-READONLY*/
    clear(): void;
    /*NO-READONLY*/
    fade(fadeCameraOptions?: CameraFadeOptions): void;
    /*NO-READONLY*/
    playAnimation(splineType: CatmullRomSpline | LinearSpline, cameraAnimationOptions: AnimationOptions): void;
    /*NO-READONLY*/
    setCamera(
        cameraPreset: string,
        setOptions?:
            | CameraFixedBoomOptions
            | CameraSetFacingOptions
            | CameraSetLocationOptions
            | CameraSetPosOptions
            | CameraSetRotOptions
            | CameraTargetOptions,
    ): void;
    /*NO-READONLY*/
    setCameraWithEase(cameraPreset: string, easeOptions: EaseOptions): void;
    /*NO-READONLY*/
    setDefaultCamera(cameraPreset: string, easeOptions?: EaseOptions): void;
    /*NO-READONLY*/
    setFov(fovCameraOptions?: CameraFovOptions): void;
    /*NO-READONLY*/
    stopShaking(): void;
}
export class CarryOverBlockEntityDataFunction extends LootItemFunction {
    private constructor();
    readonly dynamicProperties: boolean;
}
export class CatmullRomSpline {
    controlPoints: Vector3[];
}
export class ChatSendAfterEvent {
    private constructor();
    readonly message: string;
    readonly sender: Player;
    readonly targets?: Player[];
}
export class ChatSendAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: ChatSendAfterEvent) => void): (arg0: ChatSendAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: ChatSendAfterEvent) => void): void;
}
export class ChatSendBeforeEvent {
    private constructor();
    cancel: boolean;
    readonly message: string;
    readonly sender: Player;
    targets?: Player[];
}
export class ChatSendBeforeEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: ChatSendBeforeEvent) => void): (arg0: ChatSendBeforeEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: ChatSendBeforeEvent) => void): void;
}
export class ClientSystemInfo extends SystemInfo {
    private constructor();
    readonly locale: string;
    readonly maxRenderDistance: number;
    readonly platformType: PlatformType;
}
export class CommandResult {
    private constructor();
    readonly successCount: number;
}
export class Component {
    private constructor();
    readonly isValid: boolean;
    readonly typeId: string;
}
export class Container {
    private constructor();
    readonly containerRules?: ContainerRules;
    readonly emptySlotsCount: number;
    readonly isValid: boolean;
    readonly size: number;
    readonly weight: number;
    /*NO-READONLY*/
    addItem(itemStack: ItemStack): ItemStack | undefined;
    /*NO-READONLY*/
    clearAll(): void;
    contains(itemStack: ItemStack): boolean;
    find(itemStack: ItemStack): number | undefined;
    findLast(itemStack: ItemStack): number | undefined;
    firstEmptySlot(): number | undefined;
    firstItem(): number | undefined;
    getItem(slot: number): ItemStack | undefined;
    getSlot(slot: number): ContainerSlot;
    /*NO-READONLY*/
    moveItem(fromSlot: number, toSlot: number, toContainer: Container): void;
    /*NO-READONLY*/
    setItem(slot: number, itemStack?: ItemStack): void;
    /*NO-READONLY*/
    swapItems(slot: number, otherSlot: number, otherContainer: Container): void;
    /*NO-READONLY*/
    transferItem(fromSlot: number, toContainer: Container): ItemStack | undefined;
}
export class ContainerSlot {
    private constructor();
    amount: number;
    readonly isStackable: boolean;
    readonly isValid: boolean;
    keepOnDeath: boolean;
    lockMode: ItemLockMode;
    readonly maxAmount: number;
    nameTag?: string;
    readonly 'type': ItemType;
    readonly typeId: string;
    clearDynamicProperties(): void;
    getCanDestroy(): string[];
    getCanPlaceOn(): string[];
    getDynamicProperty(identifier: string): boolean | number | string | Vector3 | undefined;
    getDynamicPropertyIds(): string[];
    getDynamicPropertyTotalByteCount(): number;
    getItem(): ItemStack | undefined;
    getLore(): string[];
    getRawLore(): RawMessage[];
    getTags(): string[];
    hasItem(): boolean;
    hasTag(tag: string): boolean;
    isStackableWith(itemStack: ItemStack): boolean;
    /*NO-READONLY*/
    setCanDestroy(blockIdentifiers?: string[]): void;
    /*NO-READONLY*/
    setCanPlaceOn(blockIdentifiers?: string[]): void;
    setDynamicProperties(values: Record<string, boolean | number | string | Vector3 | undefined>): void;
    setDynamicProperty(identifier: string, value?: boolean | number | string | Vector3): void;
    /*NO-READONLY*/
    setItem(itemStack?: ItemStack): void;
    /*NO-READONLY*/
    setLore(loreList?: (RawMessage | string)[]): void;
}
export class CustomCommandOrigin {
    private constructor();
    readonly initiator?: Entity;
    readonly sourceBlock?: Block;
    readonly sourceEntity?: Entity;
    readonly sourceType: CustomCommandSource;
}
export class CustomCommandRegistry {
    private constructor();
    /*EARLY-OK*/
    registerCommand(
        customCommand: CustomCommand,
        callback: (origin: CustomCommandOrigin, ...args: any[]) => CustomCommandResult | undefined,
    ): void;
    /*EARLY-OK*/
    registerEnum(name: string, values: string[]): void;
}
export class CustomComponentParameters {
    private constructor();
    readonly params: unknown;
}
export class DamagedByEntityCondition extends LootItemCondition {
    private constructor();
    readonly entityType: string;
}
export class DataDrivenEntityTriggerAfterEvent {
    private constructor();
    readonly entity: Entity;
    readonly eventId: string;
    getModifiers(): DefinitionModifier[];
}
export class DataDrivenEntityTriggerAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: DataDrivenEntityTriggerAfterEvent) => void,
        options?: EntityDataDrivenTriggerEventOptions,
    ): (arg0: DataDrivenEntityTriggerAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: DataDrivenEntityTriggerAfterEvent) => void): void;
}
export class Dimension {
    private constructor();
    readonly heightRange: minecraftcommon.NumberRange;
    readonly id: string;
    readonly localizationKey: string;
    readonly poiManager: PoiManager;
    calculateClosestBiomeFromSeed(
        pos: Vector3,
        biomeToFind: BiomeType | string,
        options?: BiomeSearchOptions,
    ): Vector3 | undefined;
    /*NO-READONLY*/
    cloneBlocks(
        beginLocation: Vector3,
        endLocation: Vector3,
        destination: Vector3,
        cloneMode: CloneMode,
        filter?: BlockFilter,
    ): void;
    containsBiomes(volume: BlockVolumeBase, biomeFilter: BiomeFilter, isSuperset: boolean): boolean;
    containsBlock(volume: BlockVolumeBase, filter: BlockFilter, allowUnloadedChunks?: boolean): boolean;
    /*NO-READONLY*/
    createExplosion(location: Vector3, radius: number, explosionOptions?: ExplosionOptions): boolean;
    /*NO-READONLY*/
    fillBlocks(
        volume: BlockVolumeBase,
        block: BlockPermutation | BlockType | string,
        options?: BlockFillOptions,
    ): ListBlockVolume;
    getBiome(location: Vector3): BiomeType;
    getBlock(location: Vector3): Block | undefined;
    getBlockAbove(location: Vector3, options?: BlockRaycastOptions): Block | undefined;
    getBlockBelow(location: Vector3, options?: BlockRaycastOptions): Block | undefined;
    getBlockFromRay(location: Vector3, direction: Vector3, options?: BlockRaycastOptions): BlockRaycastHit | undefined;
    getBlocks(volume: BlockVolumeBase, options: BlockQueryOptions, allowUnloadedChunks?: boolean): ListBlockVolume;
    getEntities(options?: EntityQueryOptions): Entity[];
    getEntitiesAtBlockLocation(location: Vector3): Entity[];
    getEntitiesFromRay(location: Vector3, direction: Vector3, options?: EntityRaycastOptions): EntityRaycastHit[];
    getGeneratedStructures(location: Vector3): (minecraftvanilladata.MinecraftFeatureTypes | string)[];
    getLightLevel(location: Vector3): number;
    getPlayers(options?: EntityQueryOptions): Player[];
    getSkyLightLevel(location: Vector3): number;
    getTopmostBlock(locationXZ: VectorXZ, minHeight?: number): Block | undefined;
    getWeather(): WeatherType;
    isChunkLoaded(location: Vector3): boolean;
    /*NO-READONLY*/
    placeFeature(featureName: string, location: Vector3, shouldThrow?: boolean): boolean;
    /*NO-READONLY*/
    placeFeatureRule(featureRuleName: string, location: Vector3): boolean;
    /*NO-READONLY*/
    playSound(soundId: string, location: Vector3, soundOptions?: WorldSoundOptions): SoundInstance;
    /*NO-READONLY*/
    runCommand(commandString: string): CommandResult;
    /*NO-READONLY*/
    setBlockPermutation(location: Vector3, permutation: BlockPermutation): void;
    /*NO-READONLY*/
    setBlockType(location: Vector3, blockType: BlockType | string): void;
    /*NO-READONLY*/
    setWeather(weatherType: WeatherType, duration?: number): void;
    /*NO-READONLY*/
    spawnEntity<T = never>(
        identifier: EntityIdentifierType<NoInfer<T>>,
        location: Vector3,
        options?: SpawnEntityOptions,
    ): Entity;
    /*NO-READONLY*/
    spawnItem(itemStack: ItemStack, location: Vector3): Entity;
    /*NO-READONLY*/
    spawnParticle(effectName: string, location: Vector3, molangVariables?: MolangVariableMap): void;
    /*NO-READONLY*/
    spawnXp(location: Vector3, amount: number): void;
    /*NO-READONLY*/
    stopAllSounds(): void;
    /*NO-READONLY*/
    stopSound(soundId: string): void;
}
export class DimensionRegistry {
    private constructor();
    /*EARLY-OK*/
    registerCustomDimension(typeId: string): void;
}
export class DimensionType {
    private constructor();
    readonly typeId: string;
}
export class DimensionTypes {
    private constructor();
    /*EARLY-OK*/
    static get(dimensionTypeId: string): DimensionType | undefined;
    /*EARLY-OK*/
    static getAll(): DimensionType[];
}
export class Effect {
    private constructor();
    readonly amplifier: number;
    readonly displayName: string;
    readonly duration: number;
    readonly isValid: boolean;
    readonly typeId: string;
}
export class EffectAddAfterEvent {
    private constructor();
    readonly effect: Effect;
    readonly entity: Entity;
}
export class EffectAddAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: EffectAddAfterEvent) => void,
        options?: EntityEventOptions,
    ): (arg0: EffectAddAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: EffectAddAfterEvent) => void): void;
}
export class EffectAddBeforeEvent {
    private constructor();
    cancel: boolean;
    duration: number;
    readonly effectType: string;
    readonly entity: Entity;
}
export class EffectAddBeforeEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: EffectAddBeforeEvent) => void): (arg0: EffectAddBeforeEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: EffectAddBeforeEvent) => void): void;
}
export class EffectType {
    private constructor();
    getName(): string;
}
export class EffectTypes {
    private constructor();
    static get(identifier: string): EffectType | undefined;
    static getAll(): EffectType[];
}
export class EmptyLootItem extends LootPoolEntry {
    private constructor();
}
export class EnchantInfo {
    private constructor();
    readonly enchantment: string;
    readonly range: minecraftcommon.NumberRange;
}
export class EnchantmentType {
    readonly id: string;
    readonly maxLevel: number;
    constructor(enchantmentType: string);
}
export class EnchantmentTypes {
    private constructor();
    static get(enchantmentId: string): EnchantmentType | undefined;
    static getAll(): EnchantmentType[];
}
export class EnchantRandomEquipmentFunction extends LootItemFunction {
    private constructor();
    readonly chance: number;
}
export class EnchantRandomlyFunction extends LootItemFunction {
    private constructor();
    readonly treasure: boolean;
}
export class EnchantWithLevelsFunction extends LootItemFunction {
    private constructor();
    readonly levels: minecraftcommon.NumberRange;
    readonly treasure: boolean;
}
export class Entity {
    private constructor();
    readonly dimension: Dimension;
    readonly id: string;
    readonly isClimbing: boolean;
    readonly isFalling: boolean;
    readonly isInWater: boolean;
    readonly isOnGround: boolean;
    readonly isSleeping: boolean;
    isSneaking: boolean;
    readonly isSprinting: boolean;
    readonly isSwimming: boolean;
    readonly isValid: boolean;
    readonly localizationKey: string;
    readonly location: Vector3;
    nameplateDepthTested: boolean;
    nameplateRenderDistance: number;
    nameTag: string;
    readonly scoreboardIdentity?: ScoreboardIdentity;
    readonly target?: Entity;
    readonly typeId: string;
    /*NO-READONLY*/
    addEffect(effectType: EffectType | string, duration: number, options?: EntityEffectOptions): Effect | undefined;
    /*NO-READONLY*/
    addItem(itemStack: ItemStack): ItemStack | undefined;
    /*NO-READONLY*/
    addTag(tag: string): boolean;
    /*NO-READONLY*/
    applyDamage(amount: number, options?: EntityApplyDamageByProjectileOptions | EntityApplyDamageOptions): boolean;
    /*NO-READONLY*/
    applyImpulse(vector: Vector3): void;
    /*NO-READONLY*/
    applyKnockback(horizontalForce: VectorXZ, verticalStrength: number): void;
    clearDynamicProperties(): void;
    /*NO-READONLY*/
    clearVelocity(): void;
    /*NO-READONLY*/
    extinguishFire(useEffects?: boolean): boolean;
    getAABB(): AABB;
    getAllBlocksStandingOn(options?: GetBlocksStandingOnOptions): Block[];
    getBlockFromViewDirection(options?: BlockRaycastOptions): BlockRaycastHit | undefined;
    getBlockStandingOn(options?: GetBlocksStandingOnOptions): Block | undefined;
    getComponent<T extends string>(componentId: T): EntityComponentReturnType<T> | undefined;
    getComponents(): EntityComponent[];
    getDynamicProperty(identifier: string): boolean | number | string | Vector3 | undefined;
    getDynamicPropertyIds(): string[];
    getDynamicPropertyTotalByteCount(): number;
    getEffect(effectType: EffectType | string): Effect | undefined;
    getEffects(): Effect[];
    getEntitiesFromViewDirection(options?: EntityRaycastOptions): EntityRaycastHit[];
    getHeadLocation(): Vector3;
    getProperty(identifier: string): boolean | number | string | undefined;
    getRotation(): Vector2;
    getTags(): string[];
    getVelocity(): Vector3;
    getViewDirection(): Vector3;
    hasComponent(componentId: string): boolean;
    hasTag(tag: string): boolean;
    /*NO-READONLY*/
    kill(): boolean;
    /*NO-READONLY*/
    lookAt(targetLocation: Vector3): void;
    matches(options: EntityQueryOptions): boolean;
    /*NO-READONLY*/
    playAnimation(animationName: string, options?: PlayAnimationOptions): void;
    /*NO-READONLY*/
    remove(): void;
    /*NO-READONLY*/
    removeEffect(effectType: EffectType | string): boolean;
    /*NO-READONLY*/
    removeTag(tag: string): boolean;
    /*NO-READONLY*/
    resetProperty(identifier: string): boolean | number | string;
    /*NO-READONLY*/
    runCommand(commandString: string): CommandResult;
    setDynamicProperties(values: Record<string, boolean | number | string | Vector3 | undefined>): void;
    setDynamicProperty(identifier: string, value?: boolean | number | string | Vector3): void;
    /*NO-READONLY*/
    setOnFire(seconds: number, useEffects?: boolean): boolean;
    /*NO-READONLY*/
    setProperty(identifier: string, value: boolean | number | string): void;
    /*NO-READONLY*/
    setRotation(rotation: Vector2): void;
    /*NO-READONLY*/
    teleport(location: Vector3, teleportOptions?: TeleportOptions): void;
    /*NO-READONLY*/
    triggerEvent(eventName: string): void;
    /*NO-READONLY*/
    tryTeleport(location: Vector3, teleportOptions?: TeleportOptions): boolean;
}
export class EntityAddRiderComponent extends EntityComponent {
    private constructor();
    readonly entityType: string;
    readonly spawnEvent: string;
    static readonly componentId = 'minecraft:addrider';
}
export class EntityAgeableComponent extends EntityComponent {
    private constructor();
    readonly duration: number;
    readonly growUp: Trigger;
    readonly transformToItem: string;
    static readonly componentId = 'minecraft:ageable';
    getDropItems(): string[];
    getFeedItems(): EntityDefinitionFeedItem[];
}
export class EntityAttributeComponent extends EntityComponent {
    private constructor();
    readonly currentValue: number;
    readonly defaultValue: number;
    readonly effectiveMax: number;
    readonly effectiveMin: number;
    /*NO-READONLY*/
    resetToDefaultValue(): void;
    /*NO-READONLY*/
    resetToMaxValue(): void;
    /*NO-READONLY*/
    resetToMinValue(): void;
    /*NO-READONLY*/
    setCurrentValue(value: number): boolean;
}
export class EntityBaseMovementComponent extends EntityComponent {
    private constructor();
    readonly maxTurn: number;
}
export class EntityBreathableComponent extends EntityComponent {
    private constructor();
    airSupply: number;
    readonly breathesAir: boolean;
    readonly breathesLava: boolean;
    readonly breathesSolids: boolean;
    readonly breathesWater: boolean;
    readonly canBreathe: boolean;
    readonly generatesBubbles: boolean;
    readonly inhaleTime: number;
    readonly suffocateTime: number;
    readonly totalSupply: number;
    static readonly componentId = 'minecraft:breathable';
    getBreatheBlocks(): BlockPermutation[];
    getNonBreatheBlocks(): BlockPermutation[];
}
export class EntityCanClimbComponent extends EntityComponent {
    private constructor();
    static readonly componentId = 'minecraft:can_climb';
}
export class EntityCanFlyComponent extends EntityComponent {
    private constructor();
    static readonly componentId = 'minecraft:can_fly';
}
export class EntityCanPowerJumpComponent extends EntityComponent {
    private constructor();
    static readonly componentId = 'minecraft:can_power_jump';
}
export class EntityColor2Component extends EntityComponent {
    private constructor();
    readonly value: PaletteColor;
    static readonly componentId = 'minecraft:color2';
}
export class EntityColorComponent extends EntityComponent {
    private constructor();
    value: number;
    static readonly componentId = 'minecraft:color';
}
export class EntityComponent extends Component {
    private constructor();
    readonly entity: Entity;
}
export class EntityContainerClosedAfterEvent {
    private constructor();
    readonly closeSource: ContainerAccessSource;
    readonly entity: Entity;
}
export class EntityContainerClosedAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: EntityContainerClosedAfterEvent) => void,
        options?: EntityContainerAccessEventOptions,
    ): (arg0: EntityContainerClosedAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: EntityContainerClosedAfterEvent) => void): void;
}
export class EntityContainerOpenedAfterEvent {
    private constructor();
    readonly entity: Entity;
    readonly openSource: ContainerAccessSource;
}
export class EntityContainerOpenedAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: EntityContainerOpenedAfterEvent) => void,
        options?: EntityContainerAccessEventOptions,
    ): (arg0: EntityContainerOpenedAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: EntityContainerOpenedAfterEvent) => void): void;
}
export class EntityDefinitionFeedItem {
    private constructor();
    readonly growth: number;
    readonly item: string;
    readonly resultItem?: string;
}
export class EntityDieAfterEvent {
    private constructor();
    readonly damageSource: EntityDamageSource;
    readonly deadEntity: Entity;
}
export class EntityDieAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: EntityDieAfterEvent) => void,
        options?: EntityEventOptions,
    ): (arg0: EntityDieAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: EntityDieAfterEvent) => void): void;
}
export class EntityEnderInventoryComponent extends EntityComponent {
    private constructor();
    readonly container: Container;
    static readonly componentId = 'minecraft:ender_inventory';
}
export class EntityEquippableComponent extends EntityComponent {
    private constructor();
    readonly totalArmor: number;
    readonly totalToughness: number;
    static readonly componentId = 'minecraft:equippable';
    getEquipment(equipmentSlot: EquipmentSlot): ItemStack | undefined;
    getEquipmentSlot(equipmentSlot: EquipmentSlot): ContainerSlot;
    /*NO-READONLY*/
    setEquipment(equipmentSlot: EquipmentSlot, itemStack?: ItemStack): boolean;
}
export class EntityExhaustionComponent extends EntityAttributeComponent {
    private constructor();
    static readonly componentId = 'minecraft:player.exhaustion';
}
export class EntityFireImmuneComponent extends EntityComponent {
    private constructor();
    static readonly componentId = 'minecraft:fire_immune';
}
export class EntityFloatsInLiquidComponent extends EntityComponent {
    private constructor();
    static readonly componentId = 'minecraft:floats_in_liquid';
}
export class EntityFlyingSpeedComponent extends EntityComponent {
    private constructor();
    value: number;
    static readonly componentId = 'minecraft:flying_speed';
}
export class EntityFrictionModifierComponent extends EntityComponent {
    private constructor();
    readonly value: number;
    static readonly componentId = 'minecraft:friction_modifier';
}
export class EntityHasMarkVariantCondition extends LootItemCondition {
    private constructor();
    readonly value: number;
}
export class EntityHasVariantCondition extends LootItemCondition {
    private constructor();
    readonly value: number;
}
export class EntityHealableComponent extends EntityComponent {
    private constructor();
    readonly forceUse: boolean;
    static readonly componentId = 'minecraft:healable';
    getFeedItems(): FeedItem[];
}
export class EntityHealAfterEvent {
    private constructor();
    readonly healedEntity: Entity;
    readonly healing: number;
    readonly healSource: EntityHealSource;
}
export class EntityHealAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: EntityHealAfterEvent) => void,
        options?: EntityHealEventOptions,
    ): (arg0: EntityHealAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: EntityHealAfterEvent) => void): void;
}
export class EntityHealBeforeEvent {
    private constructor();
    cancel: boolean;
    readonly healedEntity: Entity;
    healing: number;
    readonly healSource: EntityHealSource;
}
export class EntityHealBeforeEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: EntityHealBeforeEvent) => void,
        options?: EntityHealEventOptions,
    ): (arg0: EntityHealBeforeEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: EntityHealBeforeEvent) => void): void;
}
export class EntityHealSource {
    private constructor();
    readonly cause: EntityHealCause;
}
export class EntityHealthChangedAfterEvent {
    private constructor();
    readonly entity: Entity;
    readonly newValue: number;
    readonly oldValue: number;
}
export class EntityHealthChangedAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: EntityHealthChangedAfterEvent) => void,
        options?: EntityEventOptions,
    ): (arg0: EntityHealthChangedAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: EntityHealthChangedAfterEvent) => void): void;
}
export class EntityHealthComponent extends EntityAttributeComponent {
    private constructor();
    static readonly componentId = 'minecraft:health';
}
export class EntityHitBlockAfterEvent {
    private constructor();
    readonly blockFace: Direction;
    readonly damagingEntity: Entity;
    readonly hitBlock: Block;
    readonly hitBlockPermutation: BlockPermutation;
}
export class EntityHitBlockAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: EntityHitBlockAfterEvent) => void,
        options?: EntityEventOptions,
    ): (arg0: EntityHitBlockAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: EntityHitBlockAfterEvent) => void): void;
}
export class EntityHitEntityAfterEvent {
    private constructor();
    readonly damagingEntity: Entity;
    readonly hitEntity: Entity;
}
export class EntityHitEntityAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: EntityHitEntityAfterEvent) => void,
        options?: EntityEventOptions,
    ): (arg0: EntityHitEntityAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: EntityHitEntityAfterEvent) => void): void;
}
export class EntityHungerComponent extends EntityAttributeComponent {
    private constructor();
    static readonly componentId = 'minecraft:player.hunger';
}
export class EntityHurtAfterEvent {
    private constructor();
    readonly damage: number;
    readonly damageSource: EntityDamageSource;
    readonly hurtEntity: Entity;
}
export class EntityHurtAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: EntityHurtAfterEvent) => void,
        options?: EntityHurtAfterEventOptions,
    ): (arg0: EntityHurtAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: EntityHurtAfterEvent) => void): void;
}
export class EntityHurtBeforeEvent {
    private constructor();
    cancel: boolean;
    damage: number;
    readonly damageSource: EntityDamageSource;
    readonly hurtEntity: Entity;
}
export class EntityHurtBeforeEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: EntityHurtBeforeEvent) => void,
        options?: EntityHurtBeforeEventOptions,
    ): (arg0: EntityHurtBeforeEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: EntityHurtBeforeEvent) => void): void;
}
export class EntityInventoryComponent extends EntityComponent {
    private constructor();
    readonly additionalSlotsPerStrength: number;
    readonly canBeSiphonedFrom: boolean;
    readonly container: Container;
    readonly containerType: string;
    readonly inventorySize: number;
    readonly 'private': boolean;
    readonly restrictToOwner: boolean;
    static readonly componentId = 'minecraft:inventory';
}
export class EntityIsBabyComponent extends EntityComponent {
    private constructor();
    static readonly componentId = 'minecraft:is_baby';
}
export class EntityIsChargedComponent extends EntityComponent {
    private constructor();
    static readonly componentId = 'minecraft:is_charged';
}
export class EntityIsChestedComponent extends EntityComponent {
    private constructor();
    static readonly componentId = 'minecraft:is_chested';
}
export class EntityIsDyeableComponent extends EntityComponent {
    private constructor();
    static readonly componentId = 'minecraft:is_dyeable';
}
export class EntityIsHiddenWhenInvisibleComponent extends EntityComponent {
    private constructor();
    static readonly componentId = 'minecraft:is_hidden_when_invisible';
}
export class EntityIsIgnitedComponent extends EntityComponent {
    private constructor();
    static readonly componentId = 'minecraft:is_ignited';
}
export class EntityIsIllagerCaptainComponent extends EntityComponent {
    private constructor();
    static readonly componentId = 'minecraft:is_illager_captain';
}
export class EntityIsSaddledComponent extends EntityComponent {
    private constructor();
    static readonly componentId = 'minecraft:is_saddled';
}
export class EntityIsShakingComponent extends EntityComponent {
    private constructor();
    static readonly componentId = 'minecraft:is_shaking';
}
export class EntityIsShearedComponent extends EntityComponent {
    private constructor();
    static readonly componentId = 'minecraft:is_sheared';
}
export class EntityIsStackableComponent extends EntityComponent {
    private constructor();
    static readonly componentId = 'minecraft:is_stackable';
}
export class EntityIsStunnedComponent extends EntityComponent {
    private constructor();
    static readonly componentId = 'minecraft:is_stunned';
}
export class EntityIsTamedComponent extends EntityComponent {
    private constructor();
    readonly tamedToPlayer?: Player;
    readonly tamedToPlayerId?: string;
    static readonly componentId = 'minecraft:is_tamed';
}
export class EntityItemComponent extends EntityComponent {
    private constructor();
    readonly itemStack: ItemStack;
    static readonly componentId = 'minecraft:item';
}
export class EntityItemDropAfterEvent {
    private constructor();
    readonly entity: Entity;
    readonly items: Entity[];
}
export class EntityItemDropAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: EntityItemDropAfterEvent) => void,
        options?: EntityItemDropEventOptions,
    ): (arg0: EntityItemDropAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: EntityItemDropAfterEvent) => void): void;
}
export class EntityItemPickupAfterEvent {
    private constructor();
    readonly entity: Entity;
    readonly items: ItemStack[];
}
export class EntityItemPickupAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: EntityItemPickupAfterEvent) => void,
        options?: EntityItemPickupEventOptions,
    ): (arg0: EntityItemPickupAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: EntityItemPickupAfterEvent) => void): void;
}
export class EntityItemPickupBeforeEvent {
    private constructor();
    cancel: boolean;
    readonly entity: Entity;
    readonly item: Entity;
}
export class EntityItemPickupBeforeEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: EntityItemPickupBeforeEvent) => void,
        options?: EntityItemPickupEventOptions,
    ): (arg0: EntityItemPickupBeforeEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: EntityItemPickupBeforeEvent) => void): void;
}
export class EntityKilledCondition extends LootItemCondition {
    private constructor();
    readonly entityType: string;
}
export class EntityLavaMovementComponent extends EntityAttributeComponent {
    private constructor();
    static readonly componentId = 'minecraft:lava_movement';
}
export class EntityLeashableComponent extends EntityComponent {
    private constructor();
    readonly canBeStolen: boolean;
    readonly hardDistance: number;
    readonly isLeashed: boolean;
    readonly leashHolder?: Entity;
    readonly leashHolderEntityId?: string;
    readonly maxDistance: number;
    readonly softDistance: number;
    static readonly componentId = 'minecraft:leashable';
    /*NO-READONLY*/
    leashTo(leashHolder: Entity): void;
    /*NO-READONLY*/
    unleash(): void;
}
export class EntityLoadAfterEvent {
    private constructor();
    entity: Entity;
}
export class EntityLoadAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: EntityLoadAfterEvent) => void): (arg0: EntityLoadAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: EntityLoadAfterEvent) => void): void;
}
export class EntityMarkVariantComponent extends EntityComponent {
    private constructor();
    readonly value: number;
    static readonly componentId = 'minecraft:mark_variant';
}
export class EntityMovementAmphibiousComponent extends EntityBaseMovementComponent {
    private constructor();
    static readonly componentId = 'minecraft:movement.amphibious';
}
export class EntityMovementBasicComponent extends EntityBaseMovementComponent {
    private constructor();
    static readonly componentId = 'minecraft:movement.basic';
}
export class EntityMovementComponent extends EntityAttributeComponent {
    private constructor();
    static readonly componentId = 'minecraft:movement';
}
export class EntityMovementFlyComponent extends EntityBaseMovementComponent {
    private constructor();
    static readonly componentId = 'minecraft:movement.fly';
}
export class EntityMovementGenericComponent extends EntityBaseMovementComponent {
    private constructor();
    static readonly componentId = 'minecraft:movement.generic';
}
export class EntityMovementGlideComponent extends EntityBaseMovementComponent {
    private constructor();
    readonly speedWhenTurning: number;
    readonly startSpeed: number;
    static readonly componentId = 'minecraft:movement.glide';
}
export class EntityMovementHoverComponent extends EntityBaseMovementComponent {
    private constructor();
    static readonly componentId = 'minecraft:movement.hover';
}
export class EntityMovementJumpComponent extends EntityBaseMovementComponent {
    private constructor();
    static readonly componentId = 'minecraft:movement.jump';
}
export class EntityMovementSkipComponent extends EntityBaseMovementComponent {
    private constructor();
    static readonly componentId = 'minecraft:movement.skip';
}
export class EntityMovementSwayComponent extends EntityBaseMovementComponent {
    private constructor();
    readonly swayAmplitude: number;
    readonly swayFrequency: number;
    static readonly componentId = 'minecraft:movement.sway';
}
export class EntityNavigationClimbComponent extends EntityNavigationComponent {
    private constructor();
    static readonly componentId = 'minecraft:navigation.climb';
}
export class EntityNavigationComponent extends EntityComponent {
    private constructor();
    readonly avoidDamageBlocks: boolean;
    readonly avoidPortals: boolean;
    readonly avoidSun: boolean;
    readonly avoidWater: boolean;
    readonly canBreach: boolean;
    readonly canBreakDoors: boolean;
    readonly canFloat: boolean;
    readonly canJump: boolean;
    readonly canOpenDoors: boolean;
    readonly canOpenIronDoors: boolean;
    readonly canPassDoors: boolean;
    readonly canPathFromAir: boolean;
    readonly canPathOverLava: boolean;
    readonly canPathOverWater: boolean;
    readonly canSink: boolean;
    readonly canSwim: boolean;
    readonly canWalk: boolean;
    readonly canWalkInLava: boolean;
    readonly isAmphibious: boolean;
}
export class EntityNavigationFloatComponent extends EntityNavigationComponent {
    private constructor();
    static readonly componentId = 'minecraft:navigation.float';
}
export class EntityNavigationFlyComponent extends EntityNavigationComponent {
    private constructor();
    static readonly componentId = 'minecraft:navigation.fly';
}
export class EntityNavigationGenericComponent extends EntityNavigationComponent {
    private constructor();
    static readonly componentId = 'minecraft:navigation.generic';
}
export class EntityNavigationHoverComponent extends EntityNavigationComponent {
    private constructor();
    static readonly componentId = 'minecraft:navigation.hover';
}
export class EntityNavigationWalkComponent extends EntityNavigationComponent {
    private constructor();
    static readonly componentId = 'minecraft:navigation.walk';
}
export class EntityNpcComponent extends EntityComponent {
    private constructor();
    defaultScene: string;
    name: string;
    skinIndex: number;
    static readonly componentId = 'minecraft:npc';
}
export class EntityOnFireComponent extends EntityComponent {
    private constructor();
    readonly onFireTicksRemaining: number;
    static readonly componentId = 'minecraft:onfire';
}
export class EntityProjectileComponent extends EntityComponent {
    private constructor();
    airInertia: number;
    catchFireOnHurt: boolean;
    critParticlesOnProjectileHurt: boolean;
    destroyOnProjectileHurt: boolean;
    gravity: number;
    hitEntitySound?: string;
    hitGroundSound?: string;
    hitParticle?: string;
    lightningStrikeOnHit: boolean;
    liquidInertia: number;
    onFireTime: number;
    owner?: Entity;
    shouldBounceOnHit: boolean;
    stopOnHit: boolean;
    static readonly componentId = 'minecraft:projectile';
    /*NO-READONLY*/
    shoot(velocity: Vector3, options?: ProjectileShootOptions): void;
}
export class EntityPushThroughComponent extends EntityComponent {
    private constructor();
    readonly value: number;
    static readonly componentId = 'minecraft:push_through';
}
export class EntityRemoveAfterEvent {
    private constructor();
    readonly removedEntityId: string;
    readonly typeId: string;
}
export class EntityRemoveAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: EntityRemoveAfterEvent) => void,
        options?: EntityEventOptions,
    ): (arg0: EntityRemoveAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: EntityRemoveAfterEvent) => void): void;
}
export class EntityRemoveBeforeEvent {
    private constructor();
    readonly removedEntity: Entity;
}
export class EntityRemoveBeforeEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: EntityRemoveBeforeEvent) => void): (arg0: EntityRemoveBeforeEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: EntityRemoveBeforeEvent) => void): void;
}
export class EntityRideableComponent extends EntityComponent {
    private constructor();
    readonly controllingSeat: number;
    readonly crouchingSkipInteract: boolean;
    readonly interactText: string;
    readonly passengerMaxWidth: number;
    readonly pullInEntities: boolean;
    readonly riderCanInteract: boolean;
    readonly seatCount: number;
    static readonly componentId = 'minecraft:rideable';
    /*NO-READONLY*/
    addRider(rider: Entity): boolean;
    /*NO-READONLY*/
    ejectRider(rider: Entity): void;
    /*NO-READONLY*/
    ejectRiders(): void;
    getFamilyTypes(): string[];
    getRiders(): Entity[];
    getSeats(): Seat[];
}
export class EntityRidingComponent extends EntityComponent {
    private constructor();
    readonly entityRidingOn: Entity;
    static readonly componentId = 'minecraft:riding';
}
export class EntitySaturationComponent extends EntityAttributeComponent {
    private constructor();
    static readonly componentId = 'minecraft:player.saturation';
}
export class EntityScaleComponent extends EntityComponent {
    private constructor();
    readonly value: number;
    static readonly componentId = 'minecraft:scale';
}
export class EntitySkinIdComponent extends EntityComponent {
    private constructor();
    readonly value: number;
    static readonly componentId = 'minecraft:skin_id';
}
export class EntitySpawnAfterEvent {
    private constructor();
    readonly cause: EntityInitializationCause;
    entity: Entity;
}
export class EntitySpawnAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: EntitySpawnAfterEvent) => void): (arg0: EntitySpawnAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: EntitySpawnAfterEvent) => void): void;
}
export class EntityStartSneakingAfterEvent {
    private constructor();
    readonly entity: Entity;
}
export class EntityStartSneakingAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: EntityStartSneakingAfterEvent) => void,
        options?: EntitySneakingChangedEventOptions,
    ): (arg0: EntityStartSneakingAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: EntityStartSneakingAfterEvent) => void): void;
}
export class EntityStopSneakingAfterEvent {
    private constructor();
    readonly entity: Entity;
}
export class EntityStopSneakingAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: EntityStopSneakingAfterEvent) => void,
        options?: EntitySneakingChangedEventOptions,
    ): (arg0: EntityStopSneakingAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: EntityStopSneakingAfterEvent) => void): void;
}
export class EntityStrengthComponent extends EntityComponent {
    private constructor();
    readonly max: number;
    readonly value: number;
    static readonly componentId = 'minecraft:strength';
}
export class EntityTameableComponent extends EntityComponent {
    private constructor();
    readonly getTameItems: ItemStack[];
    readonly isTamed: boolean;
    readonly probability: number;
    readonly tamedToPlayer?: Player;
    readonly tamedToPlayerId?: string;
    static readonly componentId = 'minecraft:tameable';
    /*NO-READONLY*/
    tame(player: Player): boolean;
}
export class EntityTamedAfterEvent {
    private constructor();
    readonly entity: Entity;
    readonly tamingEntity: Entity;
}
export class EntityTamedAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: EntityTamedAfterEvent) => void,
        options?: EntityTamedEventOptions,
    ): (arg0: EntityTamedAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: EntityTamedAfterEvent) => void): void;
}
export class EntityTamedBeforeEvent {
    private constructor();
    cancel: boolean;
    readonly entity: Entity;
    readonly tamingEntity: Entity;
}
export class EntityTamedBeforeEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: EntityTamedBeforeEvent) => void,
        options?: EntityTamedEventOptions,
    ): (arg0: EntityTamedBeforeEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: EntityTamedBeforeEvent) => void): void;
}
export class EntityTameMountComponent extends EntityComponent {
    private constructor();
    readonly isTamed: boolean;
    readonly isTamedToPlayer: boolean;
    readonly tamedToPlayer?: Player;
    readonly tamedToPlayerId?: string;
    static readonly componentId = 'minecraft:tamemount';
    /*NO-READONLY*/
    tame(showParticles: boolean): void;
    /*NO-READONLY*/
    tameToPlayer(showParticles: boolean, player: Player): boolean;
}
export class EntityType {
    private constructor();
    readonly id: string;
    readonly localizationKey: string;
}
export class EntityTypeFamilyComponent extends EntityComponent {
    private constructor();
    static readonly componentId = 'minecraft:type_family';
    getTypeFamilies(): string[];
    hasTypeFamily(typeFamily: string): boolean;
}
export class EntityTypes {
    private constructor();
    static get<T = never>(identifier: EntityIdentifierType<NoInfer<T>>): EntityType | undefined;
    static getAll(): EntityType[];
}
export class EntityUnderwaterMovementComponent extends EntityAttributeComponent {
    private constructor();
    static readonly componentId = 'minecraft:underwater_movement';
}
export class EntityUpgradeAfterEvent {
    private constructor();
    readonly entity: Entity;
    readonly upgradeId: string;
    getModifiers(): DefinitionModifier[];
}
export class EntityUpgradeAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: EntityUpgradeAfterEvent) => void,
        options?: EntityDataDrivenTriggerEventOptions,
    ): (arg0: EntityUpgradeAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: EntityUpgradeAfterEvent) => void): void;
}
export class EntityVariantComponent extends EntityComponent {
    private constructor();
    readonly value: number;
    static readonly componentId = 'minecraft:variant';
}
export class EntityWantsJockeyComponent extends EntityComponent {
    private constructor();
    static readonly componentId = 'minecraft:wants_jockey';
}
export class EntityWaypoint extends Waypoint {
    readonly entity: Entity;
    readonly entityRules: EntityVisibilityRules;
    constructor(
        entity: Entity,
        textureSelector: WaypointTextureSelector,
        entityRules: EntityVisibilityRules,
        color?: RGB,
    );
}
export class ExplorationMapFunction extends LootItemFunction {
    private constructor();
    readonly destination: string;
}
export class ExplosionAfterEvent {
    private constructor();
    readonly dimension: Dimension;
    readonly source?: Entity;
    getImpactedBlocks(): Block[];
}
export class ExplosionAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: ExplosionAfterEvent) => void): (arg0: ExplosionAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: ExplosionAfterEvent) => void): void;
}
export class ExplosionBeforeEvent extends ExplosionAfterEvent {
    private constructor();
    cancel: boolean;
    setImpactedBlocks(blocks: Block[]): void;
}
export class ExplosionBeforeEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: ExplosionBeforeEvent) => void): (arg0: ExplosionBeforeEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: ExplosionBeforeEvent) => void): void;
}
export class ExplosionDecayFunction extends LootItemFunction {
    private constructor();
}
export class FeedItem {
    private constructor();
    readonly healAmount: number;
    readonly item: string;
    readonly resultItem?: string;
    getEffects(): FeedItemEffect[];
}
export class FeedItemEffect {
    private constructor();
    readonly amplifier: number;
    readonly chance: number;
    readonly duration: number;
    readonly name: string;
}
export class FillContainerFunction extends LootItemFunction {
    private constructor();
    readonly lootTable: string;
}
export class FluidContainer {
    private constructor();
    static readonly maxFillLevel = 6;
    static readonly minFillLevel = 0;
}
export class FogSettings {
    private constructor();
    /*NO-READONLY*/
    getStack(): string[];
    /*NO-READONLY*/
    getTags(): string[];
    /*NO-READONLY*/
    pop(tag?: string): string | undefined;
    /*NO-READONLY*/
    push(fogId: string, tag?: string): number;
    /*NO-READONLY*/
    remove(tag?: string): boolean;
    /*NO-READONLY*/
    setStack(fogIds: string[], tag?: string): void;
}
export class GameRuleChangeAfterEvent {
    private constructor();
    readonly rule: GameRule;
    readonly value: boolean | number;
}
export class GameRuleChangeAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: GameRuleChangeAfterEvent) => void): (arg0: GameRuleChangeAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: GameRuleChangeAfterEvent) => void): void;
}
export class GameRules {
    private constructor();
    commandBlockOutput: boolean;
    commandBlocksEnabled: boolean;
    doDayLightCycle: boolean;
    doEntityDrops: boolean;
    doFireTick: boolean;
    doImmediateRespawn: boolean;
    doInsomnia: boolean;
    doLimitedCrafting: boolean;
    doMobLoot: boolean;
    doMobSpawning: boolean;
    doTileDrops: boolean;
    doWeatherCycle: boolean;
    drowningDamage: boolean;
    fallDamage: boolean;
    fireDamage: boolean;
    freezeDamage: boolean;
    functionCommandLimit: number;
    keepInventory: boolean;
    maxCommandChainLength: number;
    mobGriefing: boolean;
    naturalRegeneration: boolean;
    playersSleepingPercentage: number;
    playerWaypoints: PlayerWaypointsMode;
    projectilesCanBreakBlocks: boolean;
    pvp: boolean;
    randomTickSpeed: number;
    recipesUnlock: boolean;
    respawnBlocksExplode: boolean;
    sendCommandFeedback: boolean;
    showBorderEffect: boolean;
    showCoordinates: boolean;
    showDaysPlayed: boolean;
    showDeathMessages: boolean;
    showRecipeMessages: boolean;
    showTags: boolean;
    spawnRadius: number;
    tntExplodes: boolean;
    tntExplosionDropDecay: boolean;
}
export class InputInfo {
    private constructor();
    readonly lastInputModeUsed: InputMode;
    readonly touchOnlyAffectsHotbar: boolean;
    getButtonState(button: InputButton): ButtonState;
    getMovementVector(): Vector2;
}
export class IsBabyCondition extends LootItemCondition {
    private constructor();
}
export class ISerializable {
    private constructor();
}
export class ItemBlockDynamicPropertiesComponent extends ItemComponent {
    private constructor();
    static readonly componentId = 'minecraft:block_actor_dynamic_properties';
    get(key: string): boolean | number | string | Vector3 | undefined;
    set(key: string, value?: boolean | number | string | Vector3): void;
    totalByteCount(): number;
}
export class ItemBookComponent extends ItemComponent {
    private constructor();
    readonly author?: string;
    readonly contents: (string | undefined)[];
    readonly isSigned: boolean;
    readonly pageCount: number;
    readonly rawContents: (RawMessage | undefined)[];
    readonly title?: string;
    static readonly componentId = 'minecraft:book';
    getPageContent(pageIndex: number): string | undefined;
    getRawPageContent(pageIndex: number): RawMessage | undefined;
    /*NO-READONLY*/
    insertPage(pageIndex: number, content: (RawMessage | string)[] | RawMessage | string): void;
    /*NO-READONLY*/
    removePage(pageIndex: number): void;
    /*NO-READONLY*/
    setContents(contents: ((RawMessage | string)[] | RawMessage | string)[]): void;
    /*NO-READONLY*/
    setPageContent(pageIndex: number, content: (RawMessage | string)[] | RawMessage | string): void;
    /*NO-READONLY*/
    signBook(title: string, author: string): void;
}
export class ItemCompleteUseAfterEvent {
    private constructor();
    readonly itemStack: ItemStack;
    readonly source: Player;
    readonly useDuration: number;
}
export class ItemCompleteUseAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: ItemCompleteUseAfterEvent) => void): (arg0: ItemCompleteUseAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: ItemCompleteUseAfterEvent) => void): void;
}
export class ItemCompleteUseEvent {
    private constructor();
    readonly itemStack: ItemStack;
    readonly source: Player;
}
export class ItemComponent extends Component {
    private constructor();
}
export class ItemComponentBeforeDurabilityDamageEvent {
    private constructor();
    readonly attackingEntity: Entity;
    durabilityDamage: number;
    readonly hitEntity: Entity;
    itemStack?: ItemStack;
}
export class ItemComponentCompleteUseEvent extends ItemCompleteUseEvent {
    private constructor();
}
export class ItemComponentConsumeEvent {
    private constructor();
    readonly itemStack: ItemStack;
    readonly source: Entity;
}
export class ItemComponentHitEntityEvent {
    private constructor();
    readonly attackingEntity: Entity;
    readonly hadEffect: boolean;
    readonly hitEntity: Entity;
    readonly itemStack?: ItemStack;
}
export class ItemComponentMineBlockEvent {
    private constructor();
    readonly block: Block;
    readonly itemStack?: ItemStack;
    readonly minedBlockPermutation: BlockPermutation;
    readonly source: Entity;
}
export class ItemComponentRegistry {
    private constructor();
    /*EARLY-OK*/
    registerCustomComponent(name: string, itemCustomComponent: ItemCustomComponent): void;
}
export class ItemComponentUseEvent {
    private constructor();
    readonly itemStack?: ItemStack;
    readonly source: Player;
}
export class ItemComponentUseOnEvent extends ItemUseOnEvent {
    private constructor();
    readonly source: Entity;
    readonly usedOnBlockPermutation: BlockPermutation;
}
export class ItemCompostableComponent extends ItemComponent {
    private constructor();
    readonly compostingChance: number;
    static readonly componentId = 'minecraft:compostable';
}
export class ItemCooldownComponent extends ItemComponent {
    private constructor();
    readonly cooldownCategory: string;
    readonly cooldownTicks: number;
    static readonly componentId = 'minecraft:cooldown';
    /*NO-READONLY*/
    getCooldownTicksRemaining(player: Player): number;
    /*NO-READONLY*/
    isCooldownCategory(cooldownCategory: string): boolean;
    /*NO-READONLY*/
    startCooldown(player: Player): void;
}
export class ItemCustomComponentInstance extends ItemComponent {
    private constructor();
    readonly customComponentParameters: CustomComponentParameters;
}
export class ItemDurabilityComponent extends ItemComponent {
    private constructor();
    damage: number;
    readonly maxDurability: number;
    unbreakable: boolean;
    static readonly componentId = 'minecraft:durability';
    /*NO-READONLY*/
    getDamageChance(unbreakingEnchantmentLevel?: number): number;
    /*NO-READONLY*/
    getDamageChanceRange(): minecraftcommon.NumberRange;
}
export class ItemDyeableComponent extends ItemComponent {
    private constructor();
    color?: RGB;
    readonly defaultColor?: RGB;
    static readonly componentId = 'minecraft:dyeable';
}
export class ItemEnchantableComponent extends ItemComponent {
    private constructor();
    readonly slots: EnchantmentSlot[];
    static readonly componentId = 'minecraft:enchantable';
    /*NO-READONLY*/
    addEnchantment(enchantment: Enchantment): void;
    /*NO-READONLY*/
    addEnchantments(enchantments: Enchantment[]): void;
    canAddEnchantment(enchantment: Enchantment): boolean;
    getEnchantment(enchantmentType: EnchantmentType | string): Enchantment | undefined;
    getEnchantments(): Enchantment[];
    hasEnchantment(enchantmentType: EnchantmentType | string): boolean;
    /*NO-READONLY*/
    removeAllEnchantments(): void;
    /*NO-READONLY*/
    removeEnchantment(enchantmentType: EnchantmentType | string): void;
}
export class ItemFoodComponent extends ItemComponent {
    private constructor();
    readonly canAlwaysEat: boolean;
    readonly nutrition: number;
    readonly saturationModifier: number;
    readonly usingConvertsTo: string;
    static readonly componentId = 'minecraft:food';
}
export class ItemInventoryComponent extends ItemComponent {
    private constructor();
    readonly container: Container;
    static readonly componentId = 'minecraft:inventory';
}
export class ItemPotionComponent extends ItemComponent {
    private constructor();
    readonly potionDeliveryType: PotionDeliveryType;
    readonly potionEffectType: PotionEffectType;
    static readonly componentId = 'minecraft:potion';
}
export class ItemReleaseUseAfterEvent {
    private constructor();
    readonly itemStack?: ItemStack;
    readonly source: Player;
    readonly useDuration: number;
}
export class ItemReleaseUseAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: ItemReleaseUseAfterEvent) => void): (arg0: ItemReleaseUseAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: ItemReleaseUseAfterEvent) => void): void;
}
export class ItemStack {
    amount: number;
    readonly isStackable: boolean;
    keepOnDeath: boolean;
    readonly localizationKey: string;
    lockMode: ItemLockMode;
    readonly maxAmount: number;
    nameTag?: string;
    readonly 'type': ItemType;
    readonly typeId: string;
    readonly weight: number;
    constructor(itemType: ItemType | string, amount?: number);
    clearDynamicProperties(): void;
    clone(): ItemStack;
    /*NO-READONLY*/
    getCanDestroy(): string[];
    /*NO-READONLY*/
    getCanPlaceOn(): string[];
    getComponent<T extends string>(componentId: T): ItemComponentReturnType<T> | undefined;
    getComponents(): ItemComponent[];
    getDynamicProperty(identifier: string): boolean | number | string | Vector3 | undefined;
    getDynamicPropertyIds(): string[];
    getDynamicPropertyTotalByteCount(): number;
    getLore(): string[];
    getRawLore(): RawMessage[];
    getTags(): string[];
    hasComponent(componentId: string): boolean;
    hasTag(tag: string): boolean;
    isStackableWith(itemStack: ItemStack): boolean;
    matches(itemName: string, states?: Record<string, boolean | number | string>): boolean;
    /*NO-READONLY*/
    setCanDestroy(blockIdentifiers?: string[]): void;
    /*NO-READONLY*/
    setCanPlaceOn(blockIdentifiers?: string[]): void;
    setDynamicProperties(values: Record<string, boolean | number | string | Vector3 | undefined>): void;
    setDynamicProperty(identifier: string, value?: boolean | number | string | Vector3): void;
    /*NO-READONLY*/
    setLore(loreList?: (RawMessage | string)[]): void;
}
export class ItemStartUseAfterEvent {
    private constructor();
    readonly itemStack: ItemStack;
    readonly source: Player;
    readonly useDuration: number;
}
export class ItemStartUseAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: ItemStartUseAfterEvent) => void): (arg0: ItemStartUseAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: ItemStartUseAfterEvent) => void): void;
}
export class ItemStartUseOnAfterEvent {
    private constructor();
    readonly block: Block;
    readonly blockFace: Direction;
    readonly itemStack?: ItemStack;
    readonly source: Player;
}
export class ItemStartUseOnAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: ItemStartUseOnAfterEvent) => void): (arg0: ItemStartUseOnAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: ItemStartUseOnAfterEvent) => void): void;
}
export class ItemStopUseAfterEvent {
    private constructor();
    readonly itemStack?: ItemStack;
    readonly source: Player;
    readonly useDuration: number;
}
export class ItemStopUseAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: ItemStopUseAfterEvent) => void): (arg0: ItemStopUseAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: ItemStopUseAfterEvent) => void): void;
}
export class ItemStopUseOnAfterEvent {
    private constructor();
    readonly block: Block;
    readonly itemStack?: ItemStack;
    readonly source: Player;
}
export class ItemStopUseOnAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: ItemStopUseOnAfterEvent) => void): (arg0: ItemStopUseOnAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: ItemStopUseOnAfterEvent) => void): void;
}
export class ItemType {
    private constructor();
    readonly id: string;
    readonly localizationKey: string;
}
export class ItemTypes {
    private constructor();
    static get(itemId: string): ItemType | undefined;
    static getAll(): ItemType[];
}
export class ItemUseAfterEvent {
    private constructor();
    itemStack: ItemStack;
    readonly source: Player;
}
export class ItemUseAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: ItemUseAfterEvent) => void): (arg0: ItemUseAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: ItemUseAfterEvent) => void): void;
}
export class ItemUseBeforeEvent extends ItemUseAfterEvent {
    private constructor();
    cancel: boolean;
}
export class ItemUseBeforeEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: ItemUseBeforeEvent) => void): (arg0: ItemUseBeforeEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: ItemUseBeforeEvent) => void): void;
}
export class ItemUseOnEvent {
    private constructor();
    readonly block: Block;
    readonly blockFace: Direction;
    readonly faceLocation: Vector3;
    readonly itemStack: ItemStack;
}
export class KilledByEntityCondition extends LootItemCondition {
    private constructor();
    readonly entityType: string;
}
export class KilledByPlayerCondition extends LootItemCondition {
    private constructor();
}
export class KilledByPlayerOrPetsCondition extends LootItemCondition {
    private constructor();
}
export class LeverActionAfterEvent extends BlockEvent {
    private constructor();
    readonly isPowered: boolean;
    readonly player: Player;
}
export class LeverActionAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: LeverActionAfterEvent) => void): (arg0: LeverActionAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: LeverActionAfterEvent) => void): void;
}
export class LinearSpline {
    controlPoints: Vector3[];
}
export class ListBlockVolume extends BlockVolumeBase {
    constructor(locations: Vector3[]);
    add(locations: Vector3[]): void;
    remove(locations: Vector3[]): void;
}
export class LocationWaypoint extends Waypoint {
    constructor(dimensionLocation: DimensionLocation, textureSelector: WaypointTextureSelector, color?: RGB);
    /*NO-READONLY*/
    setDimensionLocation(dimensionLocation: DimensionLocation): void;
}
export class LocatorBar {
    private constructor();
    readonly count: number;
    readonly maxCount: number;
    /*NO-READONLY*/
    addWaypoint(waypoint: Waypoint): void;
    /*NO-READONLY*/
    getAllWaypoints(): Waypoint[];
    /*NO-READONLY*/
    hasWaypoint(waypoint: Waypoint): boolean;
    /*NO-READONLY*/
    removeAllWaypoints(): void;
    /*NO-READONLY*/
    removeWaypoint(waypoint: Waypoint): void;
}
export class LootingEnchantFunction extends LootItemFunction {
    private constructor();
    readonly count: minecraftcommon.NumberRange;
}
export class LootItem extends LootPoolEntry {
    private constructor();
    readonly conditions: LootItemCondition[];
    readonly functions: LootItemFunction[];
    readonly name?: ItemType;
}
export class LootItemCondition {
    private constructor();
}
export class LootItemFunction {
    private constructor();
    readonly conditions: LootItemCondition[];
}
export class LootPool {
    private constructor();
    readonly bonusRolls: minecraftcommon.NumberRange;
    readonly conditions: LootItemCondition[];
    readonly entries: LootPoolEntry[];
    readonly rolls: minecraftcommon.NumberRange;
    readonly tiers?: LootPoolTiers;
}
export class LootPoolEntry {
    private constructor();
    readonly quality: number;
    readonly subTable?: LootPoolEntry;
    readonly weight: number;
}
export class LootPoolTiers {
    private constructor();
    readonly bonusChance: number;
    readonly bonusRolls: number;
    readonly initialRange: number;
}
export class LootTable {
    private constructor();
    readonly path: string;
    readonly pools: LootPool[];
}
export class LootTableEntry extends LootPoolEntry {
    private constructor();
    readonly lootTable: LootTable;
}
export class LootTableManager {
    private constructor();
    generateLootFromBlock(block: Block, tool?: ItemStack): ItemStack[] | undefined;
    generateLootFromBlockPermutation(blockPermutation: BlockPermutation, tool?: ItemStack): ItemStack[] | undefined;
    generateLootFromBlockType(scriptBlockType: BlockType, tool?: ItemStack): ItemStack[] | undefined;
    generateLootFromEntity(entity: Entity, tool?: ItemStack): ItemStack[] | undefined;
    generateLootFromEntityType(entityType: EntityType, tool?: ItemStack): ItemStack[] | undefined;
    generateLootFromTable(lootTable: LootTable, tool?: ItemStack): ItemStack[] | undefined;
    getLootTable(path: string): LootTable | undefined;
}
export class LootTableReference extends LootPoolEntry {
    private constructor();
    readonly path: string;
}
export class MatchToolCondition extends LootItemCondition {
    private constructor();
    readonly count: minecraftcommon.NumberRange;
    readonly durability: minecraftcommon.NumberRange;
    readonly enchantments: EnchantInfo[];
    readonly itemName: string;
    readonly itemTagsAll: string[];
    readonly itemTagsAny: string[];
    readonly itemTagsNone: string[];
}
export class MessageReceiveAfterEvent {
    private constructor();
    readonly id: string;
    readonly message: string;
    readonly player: Player;
}
export class MolangVariableMap {
    setColorRGB(variableName: string, color: RGB): void;
    setColorRGBA(variableName: string, color: RGBA): void;
    setFloat(variableName: string, number: number): void;
    setSpeedAndDirection(variableName: string, speed: number, direction: Vector3): void;
    setVector3(variableName: string, vector: Vector3): void;
}
export class PackSettingChangeAfterEvent {
    private constructor();
    readonly settingName: string;
    readonly settingValue: string[] | boolean | number | string;
}
export class PackSettingChangeAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: PackSettingChangeAfterEvent) => void): (arg0: PackSettingChangeAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: PackSettingChangeAfterEvent) => void): void;
}
export class PassengerOfEntityCondition extends LootItemCondition {
    private constructor();
    readonly entityType: string;
}
export class PistonActivateAfterEvent extends BlockEvent {
    private constructor();
    readonly isExpanding: boolean;
    readonly piston: BlockPistonComponent;
}
export class PistonActivateAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: PistonActivateAfterEvent) => void): (arg0: PistonActivateAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: PistonActivateAfterEvent) => void): void;
}
export class Player extends Entity {
    private constructor();
    readonly camera: Camera;
    readonly chatDisplayName: string;
    chatMessagePrefix?: string;
    chatNamePrefix?: string;
    chatNameSuffix?: string;
    readonly clientSystemInfo: ClientSystemInfo;
    commandPermissionLevel: CommandPermissionLevel;
    readonly fogSettings: FogSettings;
    readonly graphicsMode: GraphicsMode;
    readonly inputInfo: InputInfo;
    readonly inputPermissions: PlayerInputPermissions;
    readonly isEmoting: boolean;
    readonly isFlying: boolean;
    readonly isGliding: boolean;
    readonly isJumping: boolean;
    readonly level: number;
    readonly locatorBar: LocatorBar;
    readonly name: string;
    readonly onScreenDisplay: ScreenDisplay;
    readonly persistentId: string;
    readonly playerPermissionLevel: PlayerPermissionLevel;
    selectedSlotIndex: number;
    readonly totalXpNeededForNextLevel: number;
    readonly xpEarnedAtCurrentLevel: number;
    /*NO-READONLY*/
    addExperience(amount: number): number;
    /*NO-READONLY*/
    addLevels(amount: number): number;
    /*NO-READONLY*/
    clearPropertyOverridesForEntity(targetEntity: Entity | string): void;
    /*NO-READONLY*/
    eatItem(itemStack: ItemStack): void;
    getAimAssist(): PlayerAimAssist;
    getControlScheme(): ControlScheme;
    getGameMode(): GameMode;
    getItemCooldown(cooldownCategory: string): number;
    getPing(): number;
    getSpawnPoint(): DimensionLocation | undefined;
    getSplitScreenSlot(): PlayerSplitScreenSlot | undefined;
    getTotalXp(): number;
    /*NO-READONLY*/
    playMusic(trackId: string, musicOptions?: MusicOptions): void;
    /*NO-READONLY*/
    playSound(soundId: SoundDefinition | string, soundOptions?: PlayerSoundOptions): SoundInstance;
    /*NO-READONLY*/
    postClientMessage(id: string, value: string): void;
    /*NO-READONLY*/
    queueMusic(trackId: string, musicOptions?: MusicOptions): void;
    /*NO-READONLY*/
    removePropertyOverrideForEntity(targetEntity: Entity, identifier: string): void;
    /*NO-READONLY*/
    resetLevel(): void;
    sendMessage(message: (RawMessage | string)[] | RawMessage | string): void;
    /*NO-READONLY*/
    setControlScheme(controlScheme?: ControlScheme): void;
    /*NO-READONLY*/
    setGameMode(gameMode?: GameMode): void;
    /*NO-READONLY*/
    setPropertyOverrideForEntity(targetEntity: Entity, identifier: string, value: boolean | number | string): void;
    /*NO-READONLY*/
    setSpawnPoint(spawnPoint?: DimensionLocation): void;
    /*NO-READONLY*/
    spawnParticle(effectName: string, location: Vector3, molangVariables?: MolangVariableMap): void;
    /*NO-READONLY*/
    startItemCooldown(cooldownCategory: string, tickDuration: number): void;
    /*NO-READONLY*/
    stopAllSounds(): void;
    /*NO-READONLY*/
    stopMusic(): void;
    /*NO-READONLY*/
    stopSound(soundId: string): void;
}
export class PlayerAimAssist {
    private constructor();
    readonly settings?: PlayerAimAssistSettings;
    /*NO-READONLY*/
    set(settings?: PlayerAimAssistSettings): void;
}
export class PlayerBreakBlockAfterEvent extends BlockEvent {
    private constructor();
    readonly brokenBlockPermutation: BlockPermutation;
    readonly itemStackAfterBreak?: ItemStack;
    readonly itemStackBeforeBreak?: ItemStack;
    readonly player: Player;
}
export class PlayerBreakBlockAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: PlayerBreakBlockAfterEvent) => void,
        options?: BlockEventOptions,
    ): (arg0: PlayerBreakBlockAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: PlayerBreakBlockAfterEvent) => void): void;
}
export class PlayerBreakBlockBeforeEvent extends BlockEvent {
    private constructor();
    cancel: boolean;
    itemStack?: ItemStack;
    readonly player: Player;
}
export class PlayerBreakBlockBeforeEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: PlayerBreakBlockBeforeEvent) => void,
        options?: BlockEventOptions,
    ): (arg0: PlayerBreakBlockBeforeEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: PlayerBreakBlockBeforeEvent) => void): void;
}
export class PlayerButtonInputAfterEvent {
    private constructor();
    readonly button: InputButton;
    readonly newButtonState: ButtonState;
    readonly player: Player;
}
export class PlayerButtonInputAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: PlayerButtonInputAfterEvent) => void,
        options?: InputEventOptions,
    ): (arg0: PlayerButtonInputAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: PlayerButtonInputAfterEvent) => void): void;
}
export class PlayerCancelBreakingBlockAfterEvent extends BlockEvent {
    private constructor();
    readonly blockPermutation: BlockPermutation;
    readonly breakProgress: number;
    readonly face: Direction;
    readonly heldItemStack?: ItemStack;
    readonly player: Player;
}
export class PlayerCancelBreakingBlockAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: PlayerCancelBreakingBlockAfterEvent) => void,
        options?: PlayerBreakingBlockEventOptions,
    ): (arg0: PlayerCancelBreakingBlockAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: PlayerCancelBreakingBlockAfterEvent) => void): void;
}
export class PlayerCursorInventoryComponent extends EntityComponent {
    private constructor();
    readonly item?: ItemStack;
    static readonly componentId = 'minecraft:cursor_inventory';
    /*NO-READONLY*/
    clear(): void;
}
export class PlayerDimensionChangeAfterEvent {
    private constructor();
    readonly fromDimension: Dimension;
    readonly fromLocation: Vector3;
    readonly player: Player;
    readonly toDimension: Dimension;
    readonly toLocation: Vector3;
}
export class PlayerDimensionChangeAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: PlayerDimensionChangeAfterEvent) => void,
    ): (arg0: PlayerDimensionChangeAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: PlayerDimensionChangeAfterEvent) => void): void;
}
export class PlayerEmoteAfterEvent {
    private constructor();
    readonly personaPieceId: string;
    readonly player: Player;
}
export class PlayerEmoteAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: PlayerEmoteAfterEvent) => void): (arg0: PlayerEmoteAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: PlayerEmoteAfterEvent) => void): void;
}
export class PlayerGameModeChangeAfterEvent {
    private constructor();
    readonly fromGameMode: GameMode;
    readonly player: Player;
    readonly toGameMode: GameMode;
}
export class PlayerGameModeChangeAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: PlayerGameModeChangeAfterEvent) => void): (arg0: PlayerGameModeChangeAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: PlayerGameModeChangeAfterEvent) => void): void;
}
export class PlayerGameModeChangeBeforeEvent {
    private constructor();
    cancel: boolean;
    readonly fromGameMode: GameMode;
    readonly player: Player;
    toGameMode: GameMode;
}
export class PlayerGameModeChangeBeforeEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: PlayerGameModeChangeBeforeEvent) => void,
    ): (arg0: PlayerGameModeChangeBeforeEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: PlayerGameModeChangeBeforeEvent) => void): void;
}
export class PlayerHotbarSelectedSlotChangeAfterEvent {
    private constructor();
    readonly itemStack?: ItemStack;
    readonly newSlotSelected: number;
    readonly player: Player;
    readonly previousSlotSelected: number;
}
export class PlayerHotbarSelectedSlotChangeAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: PlayerHotbarSelectedSlotChangeAfterEvent) => void,
        options?: HotbarEventOptions,
    ): (arg0: PlayerHotbarSelectedSlotChangeAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: PlayerHotbarSelectedSlotChangeAfterEvent) => void): void;
}
export class PlayerInputModeChangeAfterEvent {
    private constructor();
    readonly newInputModeUsed: InputMode;
    readonly player: Player;
    readonly previousInputModeUsed: InputMode;
}
export class PlayerInputModeChangeAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: PlayerInputModeChangeAfterEvent) => void,
    ): (arg0: PlayerInputModeChangeAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: PlayerInputModeChangeAfterEvent) => void): void;
}
export class PlayerInputPermissionCategoryChangeAfterEvent {
    private constructor();
    readonly category: InputPermissionCategory;
    readonly enabled: boolean;
    readonly player: Player;
}
export class PlayerInputPermissionCategoryChangeAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: PlayerInputPermissionCategoryChangeAfterEvent) => void,
    ): (arg0: PlayerInputPermissionCategoryChangeAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: PlayerInputPermissionCategoryChangeAfterEvent) => void): void;
}
export class PlayerInputPermissions {
    private constructor();
    /*NO-READONLY*/
    isPermissionCategoryEnabled(permissionCategory: InputPermissionCategory): boolean;
    /*NO-READONLY*/
    setPermissionCategory(permissionCategory: InputPermissionCategory, isEnabled: boolean): void;
}
export class PlayerInteractWithBlockAfterEvent {
    private constructor();
    readonly beforeItemStack?: ItemStack;
    readonly block: Block;
    readonly blockFace: Direction;
    readonly faceLocation: Vector3;
    readonly isFirstEvent: boolean;
    readonly itemStack?: ItemStack;
    readonly player: Player;
}
export class PlayerInteractWithBlockAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: PlayerInteractWithBlockAfterEvent) => void,
    ): (arg0: PlayerInteractWithBlockAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: PlayerInteractWithBlockAfterEvent) => void): void;
}
export class PlayerInteractWithBlockBeforeEvent {
    private constructor();
    readonly block: Block;
    readonly blockFace: Direction;
    cancel: boolean;
    readonly faceLocation: Vector3;
    readonly isFirstEvent: boolean;
    readonly itemStack?: ItemStack;
    readonly player: Player;
}
export class PlayerInteractWithBlockBeforeEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: PlayerInteractWithBlockBeforeEvent) => void,
    ): (arg0: PlayerInteractWithBlockBeforeEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: PlayerInteractWithBlockBeforeEvent) => void): void;
}
export class PlayerInteractWithEntityAfterEvent {
    private constructor();
    readonly beforeItemStack?: ItemStack;
    readonly itemStack?: ItemStack;
    readonly player: Player;
    readonly target: Entity;
}
export class PlayerInteractWithEntityAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: PlayerInteractWithEntityAfterEvent) => void,
    ): (arg0: PlayerInteractWithEntityAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: PlayerInteractWithEntityAfterEvent) => void): void;
}
export class PlayerInteractWithEntityBeforeEvent {
    private constructor();
    cancel: boolean;
    readonly itemStack?: ItemStack;
    readonly player: Player;
    readonly target: Entity;
}
export class PlayerInteractWithEntityBeforeEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: PlayerInteractWithEntityBeforeEvent) => void,
    ): (arg0: PlayerInteractWithEntityBeforeEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: PlayerInteractWithEntityBeforeEvent) => void): void;
}
export class PlayerInventoryItemChangeAfterEvent {
    private constructor();
    readonly beforeItemStack?: ItemStack;
    readonly inventoryType: PlayerInventoryType;
    readonly itemStack?: ItemStack;
    readonly player: Player;
    readonly slot: number;
}
export class PlayerInventoryItemChangeAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: PlayerInventoryItemChangeAfterEvent) => void,
        options?: InventoryItemEventOptions,
    ): (arg0: PlayerInventoryItemChangeAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: PlayerInventoryItemChangeAfterEvent) => void): void;
}
export class PlayerJoinAfterEvent {
    private constructor();
    readonly playerId: string;
    readonly playerName: string;
}
export class PlayerJoinAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: PlayerJoinAfterEvent) => void): (arg0: PlayerJoinAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: PlayerJoinAfterEvent) => void): void;
}
export class PlayerLeaveAfterEvent {
    private constructor();
    readonly playerId: string;
    readonly playerName: string;
}
export class PlayerLeaveAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: PlayerLeaveAfterEvent) => void): (arg0: PlayerLeaveAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: PlayerLeaveAfterEvent) => void): void;
}
export class PlayerLeaveBeforeEvent {
    private constructor();
    readonly player: Player;
}
export class PlayerLeaveBeforeEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: PlayerLeaveBeforeEvent) => void): (arg0: PlayerLeaveBeforeEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: PlayerLeaveBeforeEvent) => void): void;
}
export class PlayerPlaceBlockAfterEvent extends BlockEvent {
    private constructor();
    readonly player: Player;
}
export class PlayerPlaceBlockAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: PlayerPlaceBlockAfterEvent) => void,
        options?: BlockEventOptions,
    ): (arg0: PlayerPlaceBlockAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: PlayerPlaceBlockAfterEvent) => void): void;
}
export class PlayerPlaceBlockBeforeEvent extends BlockEvent {
    private constructor();
    cancel: boolean;
    readonly face: Direction;
    readonly faceLocation: Vector3;
    readonly permutationToPlace: BlockPermutation;
    readonly player: Player;
}
export class PlayerPlaceBlockBeforeEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: PlayerPlaceBlockBeforeEvent) => void,
        options?: BlockEventOptions,
    ): (arg0: PlayerPlaceBlockBeforeEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: PlayerPlaceBlockBeforeEvent) => void): void;
}
export class PlayerSpawnAfterEvent {
    private constructor();
    initialSpawn: boolean;
    player: Player;
}
export class PlayerSpawnAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: PlayerSpawnAfterEvent) => void): (arg0: PlayerSpawnAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: PlayerSpawnAfterEvent) => void): void;
}
export class PlayerStartBreakingBlockAfterEvent extends BlockEvent {
    private constructor();
    readonly blockPermutation: BlockPermutation;
    readonly face: Direction;
    readonly heldItemStack?: ItemStack;
    readonly player: Player;
}
export class PlayerStartBreakingBlockAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: PlayerStartBreakingBlockAfterEvent) => void,
        options?: PlayerBreakingBlockEventOptions,
    ): (arg0: PlayerStartBreakingBlockAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: PlayerStartBreakingBlockAfterEvent) => void): void;
}
export class PlayerSwingStartAfterEvent {
    private constructor();
    readonly heldItemStack?: ItemStack;
    readonly player: Player;
    readonly swingSource: EntitySwingSource;
}
export class PlayerSwingStartAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: PlayerSwingStartAfterEvent) => void,
        options?: PlayerSwingEventOptions,
    ): (arg0: PlayerSwingStartAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: PlayerSwingStartAfterEvent) => void): void;
}
export class PlayerUseNameTagAfterEvent {
    private constructor();
    entityNamed: Entity;
    newName: string;
    player: Player;
    previousName?: string;
}
export class PlayerUseNameTagAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: PlayerUseNameTagAfterEvent) => void): (arg0: PlayerUseNameTagAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: PlayerUseNameTagAfterEvent) => void): void;
}
export class PlayerWaypoint extends EntityWaypoint {
    readonly playerRules: PlayerVisibilityRules;
    constructor(
        player: Player,
        textureSelector: WaypointTextureSelector,
        playerRules: PlayerVisibilityRules,
        color?: RGB,
    );
}
export class PoiBlockInstance {
    private constructor();
    readonly position: Vector3;
    readonly tickets: number;
    readonly 'type': PoiBlockType;
}
export class PoiBlockManager {
    private constructor();
    /*NO-READONLY*/
    addTemporary(position: Vector3, poi: PoiBlockType | string | number): void;
    /*NO-READONLY*/
    at(position: Vector3): PoiBlockType | undefined;
    /*NO-READONLY*/
    exists(position: Vector3, filter: ((arg0: PoiBlockType) => boolean) | PoiNameFilter | PoiTagFilter): boolean;
    /*NO-READONLY*/
    getInRange(
        filter: ((arg0: PoiBlockType) => boolean) | PoiNameFilter | PoiTagFilter,
        center: Vector3,
        blockRadius: number,
        occupancyFilter?: PoiBlockOccupancyFilter,
    ): PoiBlockInstance[];
    /*NO-READONLY*/
    getInRangeSorted(
        filter: ((arg0: PoiBlockType) => boolean) | PoiNameFilter | PoiTagFilter,
        center: Vector3,
        blockRadius: number,
        occupancyFilter?: PoiBlockOccupancyFilter,
    ): PoiDistancePair[];
    /*NO-READONLY*/
    getInSquare(
        filter: ((arg0: PoiBlockType) => boolean) | PoiNameFilter | PoiTagFilter,
        center: Vector3,
        blockRadius: number,
        occupancyFilter?: PoiBlockOccupancyFilter,
    ): PoiBlockInstance[];
    /*NO-READONLY*/
    release(center: Vector3): boolean;
    /*NO-READONLY*/
    take(
        filter: ((arg0: PoiBlockType) => boolean) | PoiNameFilter | PoiTagFilter,
        center: Vector3,
        blockRadius: number,
    ): Vector3 | undefined;
}
export class PoiBlockType {
    private constructor();
    readonly id: number;
    readonly name: string;
    readonly tickets: number;
    readonly usableRange: number;
    /*NO-READONLY*/
    equals(other: PoiBlockType): boolean;
    /*NO-READONLY*/
    has(tag: string): boolean;
}
export class PoiManager {
    private constructor();
    readonly blocks: PoiBlockManager;
}
export class PotionDeliveryType {
    private constructor();
    readonly id: string;
}
export class PotionEffectType {
    private constructor();
    readonly durationTicks?: number;
    readonly id: string;
}
export class Potions {
    private constructor();
    static getAllDeliveryTypes(): PotionDeliveryType[];
    static getAllEffectTypes(): PotionEffectType[];
    static getDeliveryType(potionDeliveryId: string): PotionDeliveryType | undefined;
    static getEffectType(potionEffectId: string): PotionEffectType | undefined;
    static resolve<
        T extends string = minecraftvanilladata.MinecraftPotionEffectTypes,
        U extends string = minecraftvanilladata.MinecraftPotionDeliveryTypes,
    >(potionEffectType: PotionEffectType | T, potionDeliveryType: PotionDeliveryType | U): ItemStack;
}
export class PressurePlatePopAfterEvent extends BlockEvent {
    private constructor();
    readonly previousRedstonePower: number;
    readonly redstonePower: number;
}
export class PressurePlatePopAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: PressurePlatePopAfterEvent) => void): (arg0: PressurePlatePopAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: PressurePlatePopAfterEvent) => void): void;
}
export class PressurePlatePushAfterEvent extends BlockEvent {
    private constructor();
    readonly previousRedstonePower: number;
    readonly redstonePower: number;
    readonly source: Entity;
}
export class PressurePlatePushAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: PressurePlatePushAfterEvent) => void): (arg0: PressurePlatePushAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: PressurePlatePushAfterEvent) => void): void;
}
export class PrimitiveShape {
    private constructor();
    attachedTo?: Entity;
    color: RGBA;
    readonly dimension: Dimension;
    readonly hasDuration: boolean;
    readonly location: Vector3;
    maximumRenderDistance?: number;
    rotation: Vector3;
    scale: number;
    timeLeft?: number;
    readonly totalTimeLeft?: number;
    visibleTo: Player[];
    remove(): void;
    setLocation(location: DimensionLocation | Vector3): void;
}
export class PrimitiveShapesManager {
    private constructor();
    readonly maxShapes: number;
    addText(text: TextPrimitive, dimension?: Dimension): void;
    getShapes(options?: PrimitiveShapeQueryOptions): PrimitiveShape[];
    removeAll(): void;
    removeText(text: TextPrimitive): void;
}
export class ProjectileHitBlockAfterEvent {
    private constructor();
    readonly dimension: Dimension;
    readonly hitVector: Vector3;
    readonly location: Vector3;
    readonly projectile: Entity;
    readonly source?: Entity;
    /*NO-READONLY*/
    getBlockHit(): BlockHitInformation;
}
export class ProjectileHitBlockAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: ProjectileHitBlockAfterEvent) => void): (arg0: ProjectileHitBlockAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: ProjectileHitBlockAfterEvent) => void): void;
}
export class ProjectileHitEntityAfterEvent {
    private constructor();
    readonly dimension: Dimension;
    readonly hitVector: Vector3;
    readonly location: Vector3;
    readonly projectile: Entity;
    readonly source?: Entity;
    /*NO-READONLY*/
    getEntityHit(): EntityHitInformation;
}
export class ProjectileHitEntityAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: ProjectileHitEntityAfterEvent) => void): (arg0: ProjectileHitEntityAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: ProjectileHitEntityAfterEvent) => void): void;
}
export class RandomAuxValueFunction extends LootItemFunction {
    private constructor();
    readonly values: minecraftcommon.NumberRange;
}
export class RandomBlockStateFunction extends LootItemFunction {
    private constructor();
    readonly blockState: string;
    readonly values: minecraftcommon.NumberRange;
}
export class RandomChanceCondition extends LootItemCondition {
    private constructor();
    readonly chance: number;
}
export class RandomChanceWithLootingCondition extends LootItemCondition {
    private constructor();
    readonly chance: number;
    readonly lootingMultiplier: number;
}
export class RandomDifficultyChanceCondition extends LootItemCondition {
    private constructor();
    readonly chances: number[];
}
export class RandomDyeFunction extends LootItemFunction {
    private constructor();
}
export class RandomRegionalDifficultyChanceCondition extends LootItemCondition {
    private constructor();
    readonly maxChance: number;
}
export class Scoreboard {
    private constructor();
    /*NO-READONLY*/
    addObjective(objectiveId: string, displayName?: string): ScoreboardObjective;
    /*NO-READONLY*/
    clearObjectiveAtDisplaySlot(displaySlotId: DisplaySlotId): ScoreboardObjective | undefined;
    getObjective(objectiveId: string): ScoreboardObjective | undefined;
    getObjectiveAtDisplaySlot(displaySlotId: DisplaySlotId): ScoreboardObjectiveDisplayOptions | undefined;
    getObjectives(): ScoreboardObjective[];
    getParticipants(): ScoreboardIdentity[];
    /*NO-READONLY*/
    removeObjective(objectiveId: ScoreboardObjective | string): boolean;
    /*NO-READONLY*/
    setObjectiveAtDisplaySlot(
        displaySlotId: DisplaySlotId,
        objectiveDisplaySetting: ScoreboardObjectiveDisplayOptions,
    ): ScoreboardObjective | undefined;
}
export class ScoreboardIdentity {
    private constructor();
    readonly displayName: string;
    readonly id: number;
    readonly isValid: boolean;
    readonly 'type': ScoreboardIdentityType;
    getEntity(): Entity | undefined;
}
export class ScoreboardObjective {
    private constructor();
    readonly displayName: string;
    readonly id: string;
    readonly isValid: boolean;
    /*NO-READONLY*/
    addScore(participant: Entity | ScoreboardIdentity | string, scoreToAdd: number): number;
    getParticipants(): ScoreboardIdentity[];
    getScore(participant: Entity | ScoreboardIdentity | string): number | undefined;
    getScores(): ScoreboardScoreInfo[];
    hasParticipant(participant: Entity | ScoreboardIdentity | string): boolean;
    /*NO-READONLY*/
    removeParticipant(participant: Entity | ScoreboardIdentity | string): boolean;
    /*NO-READONLY*/
    setScore(participant: Entity | ScoreboardIdentity | string, score: number): void;
}
export class ScoreboardScoreInfo {
    private constructor();
    readonly participant: ScoreboardIdentity;
    readonly score: number;
}
export class ScreenDisplay {
    private constructor();
    readonly isValid: boolean;
    /*NO-READONLY*/
    getHiddenHudElements(): HudElement[];
    /*NO-READONLY*/
    hideAllExcept(hudElements?: HudElement[]): void;
    /*NO-READONLY*/
    isForcedHidden(hudElement: HudElement): boolean;
    /*NO-READONLY*/
    resetHudElementsVisibility(): void;
    /*NO-READONLY*/
    setActionBar(text: (RawMessage | string)[] | RawMessage | string): void;
    /*NO-READONLY*/
    setHudVisibility(visible: HudVisibility, hudElements?: HudElement[]): void;
    /*NO-READONLY*/
    setTitle(title: (RawMessage | string)[] | RawMessage | string, options?: TitleDisplayOptions): void;
    /*NO-READONLY*/
    updateSubtitle(subtitle: (RawMessage | string)[] | RawMessage | string): void;
}
export class ScriptEventCommandMessageAfterEvent {
    private constructor();
    readonly id: string;
    readonly initiator?: Entity;
    readonly message: string;
    readonly sourceBlock?: Block;
    readonly sourceEntity?: Entity;
    readonly sourceType: ScriptEventSource;
}
export class ScriptEventCommandMessageAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: ScriptEventCommandMessageAfterEvent) => void,
        options?: ScriptEventMessageFilterOptions,
    ): (arg0: ScriptEventCommandMessageAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: ScriptEventCommandMessageAfterEvent) => void): void;
}
export class Seat {
    private constructor();
    readonly lockRiderRotation: number;
    readonly maxRiderCount: number;
    readonly minRiderCount: number;
    readonly position: Vector3;
    readonly seatRotation: number;
}
export class ServerMessageAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: MessageReceiveAfterEvent) => void): (arg0: MessageReceiveAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: MessageReceiveAfterEvent) => void): void;
}
export class SetArmorTrimFunction extends LootItemFunction {
    private constructor();
    readonly material: string;
    readonly pattern: string;
}
export class SetBannerDetailsFunction extends LootItemFunction {
    private constructor();
    readonly baseColor: string;
    readonly patterns: BannerPattern[];
    readonly 'type': number;
}
export class SetBookContentsFunction extends LootItemFunction {
    private constructor();
    readonly author: string;
    readonly pages: string[];
    readonly title: string;
}
export class SetDataFromColorIndexFunction extends LootItemFunction {
    private constructor();
}
export class SetItemCountFunction extends LootItemFunction {
    private constructor();
    readonly count: minecraftcommon.NumberRange;
}
export class SetItemDamageFunction extends LootItemFunction {
    private constructor();
    readonly damage: minecraftcommon.NumberRange;
}
export class SetItemDataFunction extends LootItemFunction {
    private constructor();
    readonly data: minecraftcommon.NumberRange;
}
export class SetItemLoreFunction extends LootItemFunction {
    private constructor();
    readonly lore: string[];
}
export class SetItemNameFunction extends LootItemFunction {
    private constructor();
    readonly name: string;
}
export class SetOminousBottleFunction extends LootItemFunction {
    private constructor();
    readonly amplifier: minecraftcommon.NumberRange;
}
export class SetPotionFunction extends LootItemFunction {
    private constructor();
    readonly id: string;
}
export class SetSpawnEggFunction extends LootItemFunction {
    private constructor();
    readonly id: string;
}
export class SetStewEffectFunction extends LootItemFunction {
    private constructor();
    readonly effects: number[];
}
export class ShutdownBeforeEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: ShutdownEvent) => void): (arg0: ShutdownEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: ShutdownEvent) => void): void;
}
export class ShutdownEvent {
    private constructor();
}
export class SmeltItemFunction extends LootItemFunction {
    private constructor();
}
export class SoundCompletedAfterEvent {
    private constructor();
    readonly soundInstanceId: string;
}
export class SoundCompletedAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: SoundCompletedAfterEvent) => void): (arg0: SoundCompletedAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: SoundCompletedAfterEvent) => void): void;
}
export class SoundDefinition {
    private constructor();
    readonly durationInfo?: SoundDefinitionDurationInfo;
    readonly musicInfo?: SoundDefinitionMusicInfo;
    readonly soundEventId: string;
    readonly tags?: Record<string, string[]>;
}
export class SoundDefinitionRegistry {
    private constructor();
    getDefinitions(filter?: SoundDefinitionFilter): SoundDefinition[];
}
export class SoundDurationInfo {
    private constructor();
    readonly duration: number;
    readonly isActive: boolean;
    /*NO-READONLY*/
    getPlaybackPosition(): number;
}
export class SoundInstance {
    private constructor();
    readonly durationInfo?: SoundDurationInfo;
    readonly id: string;
    readonly recipient?: Player;
    readonly soundEventId: string;
    /*NO-READONLY*/
    fade(duration: number, targetVolume: number): void;
    /*NO-READONLY*/
    pause(): void;
    /*NO-READONLY*/
    resume(): void;
    /*NO-READONLY*/
    seekTo(seconds: number): void;
    /*NO-READONLY*/
    setPitch(pitch: number): void;
    /*NO-READONLY*/
    setVolume(volume: number): void;
    /*NO-READONLY*/
    stop(): void;
}
export class SpecificEnchantFunction extends LootItemFunction {
    private constructor();
    readonly enchantments: EnchantInfo[];
}
export class StartupBeforeEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: StartupEvent) => void): (arg0: StartupEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: StartupEvent) => void): void;
}
export class StartupEvent {
    private constructor();
    readonly blockComponentRegistry: BlockComponentRegistry;
    readonly customCommandRegistry: CustomCommandRegistry;
    readonly dimensionRegistry: DimensionRegistry;
    readonly itemComponentRegistry: ItemComponentRegistry;
    readonly worldClockRegistry: WorldClockRegistry;
}
export class Structure extends ISerializable {
    private constructor();
    readonly id: string;
    readonly isValid: boolean;
    readonly size: Vector3;
    getBlockPermutation(location: Vector3): BlockPermutation | undefined;
    getIsWaterlogged(location: Vector3): boolean;
    /*NO-READONLY*/
    saveAs(identifier: string, saveMode?: StructureSaveMode): Structure;
    /*NO-READONLY*/
    saveToWorld(): void;
    /*NO-READONLY*/
    setBlockPermutation(location: Vector3, blockPermutation?: BlockPermutation, waterlogged?: boolean): void;
}
export class StructureManager {
    private constructor();
    /*NO-READONLY*/
    createEmpty(identifier: string, size: Vector3, saveMode?: StructureSaveMode): Structure;
    /*NO-READONLY*/
    createFromWorld(
        identifier: string,
        dimension: Dimension,
        from: Vector3,
        to: Vector3,
        options?: StructureCreateOptions,
    ): Structure;
    /*NO-READONLY*/
    delete(structure: string | Structure): boolean;
    /*NO-READONLY*/
    get(identifier: string): Structure | undefined;
    /*NO-READONLY*/
    getPackStructureIds(): string[];
    /*NO-READONLY*/
    getWorldStructureIds(): string[];
    /*NO-READONLY*/
    place(
        structure: string | Structure,
        dimension: Dimension,
        location: Vector3,
        options?: StructurePlaceOptions,
    ): void;
    /*NO-READONLY*/
    placeJigsaw(
        pool: string,
        targetJigsaw: string,
        maxDepth: number,
        dimension: Dimension,
        location: Vector3,
        options?: JigsawPlaceOptions,
    ): BlockBoundingBox;
    /*NO-READONLY*/
    placeJigsawStructure(
        identifier: string,
        dimension: Dimension,
        location: Vector3,
        options?: JigsawStructurePlaceOptions,
    ): BlockBoundingBox;
}
export class System {
    private constructor();
    readonly afterEvents: SystemAfterEvents;
    readonly beforeEvents: SystemBeforeEvents;
    readonly currentTick: number;
    readonly isEditorWorld: boolean;
    readonly serverSystemInfo: SystemInfo;
    /*EARLY-OK*/
    clearJob(jobId: number): void;
    /*EARLY-OK*/
    clearRun(runId: number): void;
    /*EARLY-OK*/
    run(callback: () => void): number;
    /*EARLY-OK*/
    runInterval(callback: () => void, tickInterval?: number): number;
    /*EARLY-OK*/
    runJob(generator: Generator<void, void, void>): number;
    /*EARLY-OK*/
    runTimeout(callback: () => void, tickDelay?: number): number;
    sendScriptEvent(id: string, message: string): void;
    /*EARLY-OK*/
    waitTicks(ticks: number): Promise<void>;
}
export class SystemAfterEvents {
    private constructor();
    readonly scriptEventReceive: ScriptEventCommandMessageAfterEventSignal;
}
export class SystemBeforeEvents {
    private constructor();
    readonly shutdown: ShutdownBeforeEventSignal;
    readonly startup: StartupBeforeEventSignal;
    readonly watchdogTerminate: WatchdogTerminateBeforeEventSignal;
}
export class SystemInfo {
    private constructor();
    readonly memoryTier: MemoryTier;
}
export class TargetBlockHitAfterEvent extends BlockEvent {
    private constructor();
    readonly hitVector: Vector3;
    readonly previousRedstonePower: number;
    readonly redstonePower: number;
    readonly source: Entity;
}
export class TargetBlockHitAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: TargetBlockHitAfterEvent) => void): (arg0: TargetBlockHitAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: TargetBlockHitAfterEvent) => void): void;
}
export class TextPrimitive extends PrimitiveShape {
    backfaceVisible: boolean;
    backgroundColorOverride?: RGBA;
    depthTest: boolean;
    lineGapHeight: number;
    readonly text: RawMessage | string;
    textBackfaceVisible: boolean;
    useRotation: boolean;
    constructor(location: DimensionLocation | Vector3, text: RawMessage | string);
    setText(text: RawMessage | string): void;
}
export class TickingAreaManager {
    private constructor();
    readonly chunkCount: number;
    readonly maxChunkCount: number;
    /*NO-READONLY*/
    createTickingArea(identifier: string, options: TickingAreaOptions): Promise<void>;
    /*NO-READONLY*/
    getAllTickingAreas(): TickingArea[];
    /*NO-READONLY*/
    getTickingArea(identifier: string | TickingArea): TickingArea | undefined;
    /*NO-READONLY*/
    hasCapacity(options: TickingAreaOptions): boolean;
    /*NO-READONLY*/
    hasTickingArea(identifier: string): boolean;
    /*NO-READONLY*/
    removeAllTickingAreas(): void;
    /*NO-READONLY*/
    removeTickingArea(identifier: string | TickingArea): void;
}
export class TimeMarker {
    private constructor();
    readonly name: string;
    readonly period?: number;
    readonly time: number;
}
export class Trigger {
    eventName: string;
    constructor(eventName: string);
}
export class TripWireTripAfterEvent extends BlockEvent {
    private constructor();
    readonly isPowered: boolean;
    readonly sources: Entity[];
}
export class TripWireTripAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: TripWireTripAfterEvent) => void): (arg0: TripWireTripAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: TripWireTripAfterEvent) => void): void;
}
export class WatchdogTerminateBeforeEvent {
    private constructor();
    cancel: boolean;
    readonly terminateReason: WatchdogTerminateReason;
}
export class WatchdogTerminateBeforeEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: WatchdogTerminateBeforeEvent) => void): (arg0: WatchdogTerminateBeforeEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: WatchdogTerminateBeforeEvent) => void): void;
}
export class Waypoint {
    private constructor();
    color?: RGB;
    isEnabled: boolean;
    readonly isValid: boolean;
    textureSelector: WaypointTextureSelector;
    /*NO-READONLY*/
    getDimensionLocation(): DimensionLocation;
    /*NO-READONLY*/
    remove(): void;
}
export class WeatherChangeAfterEvent {
    private constructor();
    readonly dimension: string;
    readonly newWeather: WeatherType;
    readonly previousWeather: WeatherType;
}
export class WeatherChangeAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: WeatherChangeAfterEvent) => void): (arg0: WeatherChangeAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: WeatherChangeAfterEvent) => void): void;
}
export class WeatherChangeBeforeEvent {
    private constructor();
    cancel: boolean;
    duration: number;
    newWeather: WeatherType;
    readonly previousWeather: WeatherType;
}
export class WeatherChangeBeforeEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: WeatherChangeBeforeEvent) => void): (arg0: WeatherChangeBeforeEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: WeatherChangeBeforeEvent) => void): void;
}
export class World {
    private constructor();
    readonly afterEvents: WorldAfterEvents;
    allowCheats: boolean;
    readonly beforeEvents: WorldBeforeEvents;
    readonly gameRules: GameRules;
    readonly isHardcore: boolean;
    readonly primitiveShapesManager: PrimitiveShapesManager;
    readonly scoreboard: Scoreboard;
    readonly seed: string;
    readonly soundDefinitionRegistry: SoundDefinitionRegistry;
    readonly structureManager: StructureManager;
    readonly tickingAreaManager: TickingAreaManager;
    /*NO-READONLY*/
    broadcastClientMessage(id: string, value: string): void;
    clearDynamicProperties(): void;
    getAbsoluteTime(): number;
    getAimAssist(): AimAssistRegistry;
    getAllPlayers(): Player[];
    getClock(name: string): WorldClock;
    getDay(): number;
    getDefaultSpawnLocation(): Vector3;
    getDifficulty(): Difficulty;
    getDimension(dimensionId: string): Dimension;
    getDynamicProperty(identifier: string): boolean | number | string | Vector3 | undefined;
    getDynamicPropertyIds(): string[];
    getDynamicPropertyTotalByteCount(): number;
    getEntity(id: string): Entity | undefined;
    getLootTableManager(): LootTableManager;
    getMoonPhase(): MoonPhase;
    /*EARLY-OK*/
    getPackSettings(): Record<string, string[] | boolean | number | string>;
    getPlayers(options?: EntityQueryOptions): Player[];
    getTimeOfDay(): number;
    /*NO-READONLY*/
    playMusic(trackId: string, musicOptions?: MusicOptions): void;
    /*NO-READONLY*/
    queueMusic(trackId: string, musicOptions?: MusicOptions): void;
    sendMessage(message: (RawMessage | string)[] | RawMessage | string): void;
    /*NO-READONLY*/
    setAbsoluteTime(absoluteTime: number): void;
    /*NO-READONLY*/
    setDefaultSpawnLocation(spawnLocation: Vector3): void;
    /*NO-READONLY*/
    setDifficulty(difficulty: Difficulty): void;
    setDynamicProperties(values: Record<string, boolean | number | string | Vector3 | undefined>): void;
    setDynamicProperty(identifier: string, value?: boolean | number | string | Vector3): void;
    /*NO-READONLY*/
    setTimeOfDay(timeOfDay: number | TimeOfDay): void;
    /*NO-READONLY*/
    stopMusic(): void;
}
export class WorldAfterEvents {
    private constructor();
    readonly blockContainerClosed: BlockContainerClosedAfterEventSignal;
    readonly blockContainerOpened: BlockContainerOpenedAfterEventSignal;
    readonly blockExplode: BlockExplodeAfterEventSignal;
    readonly buttonPush: ButtonPushAfterEventSignal;
    readonly chatSend: ChatSendAfterEventSignal;
    readonly dataDrivenEntityTrigger: DataDrivenEntityTriggerAfterEventSignal;
    readonly effectAdd: EffectAddAfterEventSignal;
    readonly entityContainerClosed: EntityContainerClosedAfterEventSignal;
    readonly entityContainerOpened: EntityContainerOpenedAfterEventSignal;
    readonly entityDie: EntityDieAfterEventSignal;
    readonly entityHeal: EntityHealAfterEventSignal;
    readonly entityHealthChanged: EntityHealthChangedAfterEventSignal;
    readonly entityHitBlock: EntityHitBlockAfterEventSignal;
    readonly entityHitEntity: EntityHitEntityAfterEventSignal;
    readonly entityHurt: EntityHurtAfterEventSignal;
    readonly entityItemDrop: EntityItemDropAfterEventSignal;
    readonly entityItemPickup: EntityItemPickupAfterEventSignal;
    readonly entityLoad: EntityLoadAfterEventSignal;
    readonly entityRemove: EntityRemoveAfterEventSignal;
    readonly entitySpawn: EntitySpawnAfterEventSignal;
    readonly entityStartSneaking: EntityStartSneakingAfterEventSignal;
    readonly entityStopSneaking: EntityStopSneakingAfterEventSignal;
    readonly entityTamed: EntityTamedAfterEventSignal;
    readonly entityUpgrade: EntityUpgradeAfterEventSignal;
    readonly explosion: ExplosionAfterEventSignal;
    readonly gameRuleChange: GameRuleChangeAfterEventSignal;
    readonly itemCompleteUse: ItemCompleteUseAfterEventSignal;
    readonly itemReleaseUse: ItemReleaseUseAfterEventSignal;
    readonly itemStartUse: ItemStartUseAfterEventSignal;
    readonly itemStartUseOn: ItemStartUseOnAfterEventSignal;
    readonly itemStopUse: ItemStopUseAfterEventSignal;
    readonly itemStopUseOn: ItemStopUseOnAfterEventSignal;
    readonly itemUse: ItemUseAfterEventSignal;
    readonly leverAction: LeverActionAfterEventSignal;
    readonly messageReceive: ServerMessageAfterEventSignal;
    readonly packSettingChange: PackSettingChangeAfterEventSignal;
    readonly pistonActivate: PistonActivateAfterEventSignal;
    readonly playerBreakBlock: PlayerBreakBlockAfterEventSignal;
    readonly playerButtonInput: PlayerButtonInputAfterEventSignal;
    readonly playerCancelBreakingBlock: PlayerCancelBreakingBlockAfterEventSignal;
    readonly playerDimensionChange: PlayerDimensionChangeAfterEventSignal;
    readonly playerEmote: PlayerEmoteAfterEventSignal;
    readonly playerGameModeChange: PlayerGameModeChangeAfterEventSignal;
    readonly playerHotbarSelectedSlotChange: PlayerHotbarSelectedSlotChangeAfterEventSignal;
    readonly playerInputModeChange: PlayerInputModeChangeAfterEventSignal;
    readonly playerInputPermissionCategoryChange: PlayerInputPermissionCategoryChangeAfterEventSignal;
    readonly playerInteractWithBlock: PlayerInteractWithBlockAfterEventSignal;
    readonly playerInteractWithEntity: PlayerInteractWithEntityAfterEventSignal;
    readonly playerInventoryItemChange: PlayerInventoryItemChangeAfterEventSignal;
    readonly playerJoin: PlayerJoinAfterEventSignal;
    readonly playerLeave: PlayerLeaveAfterEventSignal;
    readonly playerPlaceBlock: PlayerPlaceBlockAfterEventSignal;
    readonly playerSpawn: PlayerSpawnAfterEventSignal;
    readonly playerStartBreakingBlock: PlayerStartBreakingBlockAfterEventSignal;
    readonly playerSwingStart: PlayerSwingStartAfterEventSignal;
    readonly playerUseNameTag: PlayerUseNameTagAfterEventSignal;
    readonly pressurePlatePop: PressurePlatePopAfterEventSignal;
    readonly pressurePlatePush: PressurePlatePushAfterEventSignal;
    readonly projectileHitBlock: ProjectileHitBlockAfterEventSignal;
    readonly projectileHitEntity: ProjectileHitEntityAfterEventSignal;
    readonly soundCompleted: SoundCompletedAfterEventSignal;
    readonly targetBlockHit: TargetBlockHitAfterEventSignal;
    readonly tripWireTrip: TripWireTripAfterEventSignal;
    readonly weatherChange: WeatherChangeAfterEventSignal;
    readonly worldClockOnPaused: WorldClockOnPausedAfterEventSignal;
    readonly worldClockOnResumed: WorldClockOnResumedAfterEventSignal;
    readonly worldClockOnTimeMarker: WorldClockOnTimeMarkerAfterEventSignal;
    readonly worldClockOnTimeModified: WorldClockOnTimeModifiedAfterEventSignal;
    readonly worldLoad: WorldLoadAfterEventSignal;
}
export class WorldBeforeEvents {
    private constructor();
    readonly chatSend: ChatSendBeforeEventSignal;
    readonly effectAdd: EffectAddBeforeEventSignal;
    readonly entityHeal: EntityHealBeforeEventSignal;
    readonly entityHurt: EntityHurtBeforeEventSignal;
    readonly entityItemPickup: EntityItemPickupBeforeEventSignal;
    readonly entityRemove: EntityRemoveBeforeEventSignal;
    readonly entityTamed: EntityTamedBeforeEventSignal;
    readonly explosion: ExplosionBeforeEventSignal;
    readonly itemUse: ItemUseBeforeEventSignal;
    readonly playerBreakBlock: PlayerBreakBlockBeforeEventSignal;
    readonly playerGameModeChange: PlayerGameModeChangeBeforeEventSignal;
    readonly playerInteractWithBlock: PlayerInteractWithBlockBeforeEventSignal;
    readonly playerInteractWithEntity: PlayerInteractWithEntityBeforeEventSignal;
    readonly playerLeave: PlayerLeaveBeforeEventSignal;
    readonly playerPlaceBlock: PlayerPlaceBlockBeforeEventSignal;
    readonly weatherChange: WeatherChangeBeforeEventSignal;
    readonly worldClockOnRestart: WorldClockOnRestartBeforeEventSignal;
}
export class WorldClock {
    private constructor();
    isPaused: boolean;
    readonly name: string;
    time: number;
    readonly timeMarkers: TimeMarker[];
    /*NO-READONLY*/
    addTimeMarker(timeMarkerOptions: TimeMarkerOptions): void;
    /*NO-READONLY*/
    removeTimeMarker(timeMarker: string | TimeMarker): void;
    /*NO-READONLY*/
    rewindTo(timeMarker: string | TimeMarker): void;
    /*NO-READONLY*/
    set(timeMarker: string | TimeMarker): void;
    /*NO-READONLY*/
    skipTo(timeMarker: string | TimeMarker): void;
}
export class WorldClockOnPausedAfterEvent {
    private constructor();
    readonly clock: WorldClock;
}
export class WorldClockOnPausedAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: WorldClockOnPausedAfterEvent) => void,
        options?: WorldClockEventOptions,
    ): (arg0: WorldClockOnPausedAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: WorldClockOnPausedAfterEvent) => void): void;
}
export class WorldClockOnRestartBeforeEvent {
    private constructor();
    cancel: boolean;
    readonly clock: WorldClock;
    newTime: number;
}
export class WorldClockOnRestartBeforeEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: WorldClockOnRestartBeforeEvent) => void,
        options?: WorldClockEventOptions,
    ): (arg0: WorldClockOnRestartBeforeEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: WorldClockOnRestartBeforeEvent) => void): void;
}
export class WorldClockOnResumedAfterEvent {
    private constructor();
    readonly clock: WorldClock;
}
export class WorldClockOnResumedAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: WorldClockOnResumedAfterEvent) => void,
        options?: WorldClockEventOptions,
    ): (arg0: WorldClockOnResumedAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: WorldClockOnResumedAfterEvent) => void): void;
}
export class WorldClockOnTimeMarkerAfterEvent {
    private constructor();
    readonly clock: WorldClock;
    readonly timeMarker: TimeMarker;
}
export class WorldClockOnTimeMarkerAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: WorldClockOnTimeMarkerAfterEvent) => void,
        options?: WorldClockTimeMarkerEventOptions,
    ): (arg0: WorldClockOnTimeMarkerAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: WorldClockOnTimeMarkerAfterEvent) => void): void;
}
export class WorldClockOnTimeModifiedAfterEvent {
    private constructor();
    readonly clock: WorldClock;
}
export class WorldClockOnTimeModifiedAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(
        callback: (arg0: WorldClockOnTimeModifiedAfterEvent) => void,
        options?: WorldClockEventOptions,
    ): (arg0: WorldClockOnTimeModifiedAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: WorldClockOnTimeModifiedAfterEvent) => void): void;
}
export class WorldClockRegistry {
    private constructor();
    /*EARLY-OK*/
    registerClock(name: string, registrationOptions?: WorldClockRegistrationOptions): void;
}
export class WorldLoadAfterEvent {
    private constructor();
}
export class WorldLoadAfterEventSignal {
    private constructor();
    /*EARLY-OK*/
    subscribe(callback: (arg0: WorldLoadAfterEvent) => void): (arg0: WorldLoadAfterEvent) => void;
    /*EARLY-OK*/
    unsubscribe(callback: (arg0: WorldLoadAfterEvent) => void): void;
}
export interface AABB {
    center: Vector3;
    extent: Vector3;
}
export interface AnimationOptions {
    animation: SplineAnimation;
    totalTimeSeconds: number;
}
export interface BiomeFilter {
    excludeBiomes?: string[];
    excludeTags?: string[];
    includeBiomes?: string[];
    includeTags?: string[];
}
export interface BiomeSearchOptions {
    boundingSize?: Vector3;
}
export interface BlockBoundingBox {
    max: Vector3;
    min: Vector3;
}
export interface BlockContainerAccessEventOptions {
    accessSourceFilter?: ContainerAccessSourceFilter;
    blockFilter?: BlockFilter;
}
export interface BlockCustomComponent {
    beforeOnPlayerPlace?: (arg0: BlockComponentPlayerPlaceBeforeEvent, arg1: CustomComponentParameters) => void;
    onBlockStateChange?: (arg0: BlockComponentBlockStateChangeEvent, arg1: CustomComponentParameters) => void;
    onBreak?: (arg0: BlockComponentBlockBreakEvent, arg1: CustomComponentParameters) => void;
    onEntity?: (arg0: BlockComponentEntityEvent, arg1: CustomComponentParameters) => void;
    onEntityFallOn?: (arg0: BlockComponentEntityFallOnEvent, arg1: CustomComponentParameters) => void;
    onPlace?: (arg0: BlockComponentOnPlaceEvent, arg1: CustomComponentParameters) => void;
    onPlayerBreak?: (arg0: BlockComponentPlayerBreakEvent, arg1: CustomComponentParameters) => void;
    onPlayerInteract?: (arg0: BlockComponentPlayerInteractEvent, arg1: CustomComponentParameters) => void;
    onRandomTick?: (arg0: BlockComponentRandomTickEvent, arg1: CustomComponentParameters) => void;
    onRedstoneUpdate?: (arg0: BlockComponentRedstoneUpdateEvent, arg1: CustomComponentParameters) => void;
    onStepOff?: (arg0: BlockComponentStepOffEvent, arg1: CustomComponentParameters) => void;
    onStepOn?: (arg0: BlockComponentStepOnEvent, arg1: CustomComponentParameters) => void;
    onTick?: (arg0: BlockComponentTickEvent, arg1: CustomComponentParameters) => void;
}
export interface BlockEventOptions {
    blockTypes?: string[];
    permutations?: BlockPermutation[];
}
export interface BlockFillOptions {
    blockFilter?: BlockFilter;
    ignoreChunkBoundErrors?: boolean;
}
export interface BlockFilter {
    excludePermutations?: BlockPermutation[];
    excludeTags?: string[];
    excludeTypes?: string[];
    includePermutations?: BlockPermutation[];
    includeTags?: string[];
    includeTypes?: string[];
}
export interface BlockHitInformation {
    block: Block;
    face: Direction;
    faceLocation: Vector3;
}
export interface BlockQueryOptions extends BlockFilter {
    closest?: number;
    farthest?: number;
    location?: Vector3;
}
export interface BlockRaycastHit {
    block: Block;
    face: Direction;
    faceLocation: Vector3;
}
export interface BlockRaycastOptions extends BlockFilter {
    includeLiquidBlocks?: boolean;
    includePassableBlocks?: boolean;
    maxDistance?: number;
}
export interface CameraAttachOptions {
    entity: Entity;
    locator: EntityAttachPoint;
}
export interface CameraFadeOptions {
    fadeColor?: RGB;
    fadeTime?: CameraFadeTimeOptions;
}
export interface CameraFadeTimeOptions {
    fadeInTime: number;
    fadeOutTime: number;
    holdTime: number;
}
export interface CameraFixedBoomOptions {
    entityOffset?: Vector3;
    viewOffset?: Vector2;
}
export interface CameraFovOptions {
    easeOptions?: EaseOptions;
    fov?: number;
}
export interface CameraSetFacingOptions {
    easeOptions?: EaseOptions;
    facingEntity: Entity;
    location?: Vector3;
}
export interface CameraSetLocationOptions {
    easeOptions?: EaseOptions;
    location: Vector3;
}
export interface CameraSetPosOptions {
    easeOptions?: EaseOptions;
    facingLocation: Vector3;
    location?: Vector3;
}
export interface CameraSetRotOptions {
    easeOptions?: EaseOptions;
    location?: Vector3;
    rotation: Vector2;
}
export interface CameraShakeOptions {
    duration: number;
    intensity: number;
    type: CameraShakeType;
}
export interface CameraTargetOptions {
    offsetFromTargetCenter?: Vector3;
    targetEntity: Entity;
}
export interface ContainerAccessSource {
    entity?: Entity;
}
export interface ContainerAccessSourceFilter {
    entityFilter?: EntityFilter;
}
export interface ContainerRules {
    allowedItems: string[];
    allowNestedStorageItems: boolean;
    bannedItems: string[];
    weightLimit?: number;
}
export interface CustomCommand {
    cheatsRequired?: boolean;
    description: string;
    mandatoryParameters?: CustomCommandParameter[];
    name: string;
    optionalParameters?: CustomCommandParameter[];
    permissionLevel: CommandPermissionLevel;
}
export interface CustomCommandParameter {
    enumName?: string;
    name: string;
    type: CustomCommandParamType;
}
export interface CustomCommandResult {
    message?: string;
    status: CustomCommandStatus;
}
export interface CustomTexture {
    iconHeight: number;
    iconWidth: number;
    path: string;
}
export interface DefinitionModifier {
    addedComponentGroups: string[];
    removedComponentGroups: string[];
    triggers: Trigger[];
}
export interface DimensionLocation {
    dimension: Dimension;
    x: number;
    y: number;
    z: number;
}
export interface EaseOptions {
    easeTime?: number;
    easeType?: EasingType;
}
export interface Enchantment {
    level: number;
    type: EnchantmentType;
}
export interface EntityApplyDamageByProjectileOptions {
    damagingEntity?: Entity;
    damagingProjectile: Entity;
}
export interface EntityApplyDamageOptions {
    cause: EntityDamageCause;
    damagingEntity?: Entity;
}
export interface EntityContainerAccessEventOptions {
    accessSourceFilter?: ContainerAccessSourceFilter;
    entityFilter?: EntityFilter;
}
export interface EntityDamageSource {
    cause: EntityDamageCause;
    damagingEntity?: Entity;
    damagingProjectile?: Entity;
}
export interface EntityDataDrivenTriggerEventOptions {
    entities?: Entity[];
    entityTypes?: string[];
    eventTypes?: string[];
}
export interface EntityEffectOptions {
    amplifier?: number;
    showParticles?: boolean;
}
export interface EntityEventOptions {
    entities?: Entity[];
    entityTypes?: string[];
}
export interface EntityFilter {
    excludeFamilies?: string[];
    excludeGameModes?: GameMode[];
    excludeNames?: string[];
    excludeTags?: string[];
    excludeTypes?: string[];
    families?: string[];
    gameMode?: GameMode;
    maxHorizontalRotation?: number;
    maxLevel?: number;
    maxVerticalRotation?: number;
    minHorizontalRotation?: number;
    minLevel?: number;
    minVerticalRotation?: number;
    name?: string;
    propertyOptions?: EntityQueryPropertyOptions[];
    scoreOptions?: EntityQueryScoreOptions[];
    tags?: string[];
    type?: string;
}
export interface EntityHealEventOptions {
    allowedHealCauses?: EntityHealCause[];
    entityFilter?: EntityFilter;
}
export interface EntityHitInformation {
    entity?: Entity;
}
export interface EntityHurtAfterEventOptions {
    allowedDamageCauses?: EntityDamageCause[];
    entities?: Entity[];
    entityFilter?: EntityFilter;
    entityTypes?: string[];
}
export interface EntityHurtBeforeEventOptions {
    allowedDamageCauses?: EntityDamageCause[];
    entityFilter?: EntityFilter;
}
export interface EntityItemDropEventOptions {
    entityFilter?: EntityFilter;
    itemFilter?: ItemFilter;
}
export interface EntityItemPickupEventOptions {
    entityFilter?: EntityFilter;
    itemFilter?: ItemFilter;
}
export interface EntityQueryOptions extends EntityFilter {
    closest?: number;
    farthest?: number;
    location?: Vector3;
    maxDistance?: number;
    minDistance?: number;
    volume?: Vector3;
}
export interface EntityQueryPropertyOptions {
    exclude?: boolean;
    propertyId: string;
    value?:
        | boolean
        | string
        | EqualsComparison
        | GreaterThanComparison
        | GreaterThanOrEqualsComparison
        | LessThanComparison
        | LessThanOrEqualsComparison
        | NotEqualsComparison
        | RangeComparison;
}
export interface EntityQueryScoreOptions {
    exclude?: boolean;
    maxScore?: number;
    minScore?: number;
    objective?: string;
}
export interface EntityRaycastHit {
    distance: number;
    entity: Entity;
}
export interface EntityRaycastOptions extends EntityFilter {
    ignoreBlockCollision?: boolean;
    includeLiquidBlocks?: boolean;
    includePassableBlocks?: boolean;
    maxDistance?: number;
}
export interface EntitySneakingChangedEventOptions {
    entityFilter?: EntityFilter;
}
export interface EntityTamedEventOptions {
    entityFilter?: EntityFilter;
    tamingEntityFilter?: EntityFilter;
}
export interface EntityVisibilityRules {
    showDead?: boolean;
    showInvisible?: boolean;
    showSneaking?: boolean;
}
export interface EqualsComparison {
    equals: boolean | number | string;
}
export interface ExplosionOptions {
    allowUnderwater?: boolean;
    breaksBlocks?: boolean;
    causesFire?: boolean;
    source?: Entity;
}
export interface GetBlocksStandingOnOptions {
    blockFilter?: BlockFilter;
    ignoreThinBlocks?: boolean;
}
export interface GreaterThanComparison {
    greaterThan: number;
}
export interface GreaterThanOrEqualsComparison {
    greaterThanOrEquals: number;
}
export interface HotbarEventOptions {
    allowedSlots?: number[];
}
export interface InputEventOptions {
    buttons?: InputButton[];
    state?: ButtonState;
}
export interface InventoryItemEventOptions {
    allowedSlots?: number[];
    excludeItems?: string[];
    excludeTags?: string[];
    ignoreQuantityChange?: boolean;
    includeItems?: string[];
    includeTags?: string[];
    inventoryType?: PlayerInventoryType;
}
export interface ItemCustomComponent {
    onBeforeDurabilityDamage?: (
        arg0: ItemComponentBeforeDurabilityDamageEvent,
        arg1: CustomComponentParameters,
    ) => void;
    onCompleteUse?: (arg0: ItemComponentCompleteUseEvent, arg1: CustomComponentParameters) => void;
    onConsume?: (arg0: ItemComponentConsumeEvent, arg1: CustomComponentParameters) => void;
    onHitEntity?: (arg0: ItemComponentHitEntityEvent, arg1: CustomComponentParameters) => void;
    onMineBlock?: (arg0: ItemComponentMineBlockEvent, arg1: CustomComponentParameters) => void;
    onUse?: (arg0: ItemComponentUseEvent, arg1: CustomComponentParameters) => void;
    onUseOn?: (arg0: ItemComponentUseOnEvent, arg1: CustomComponentParameters) => void;
}
export interface ItemFilter {
    includeTypes?: (ItemType | string)[];
}
export interface JigsawPlaceOptions {
    includeEntities?: boolean;
    keepJigsaws?: boolean;
    liquidSettings?: LiquidSettings;
}
export interface JigsawStructurePlaceOptions {
    ignoreStartHeight?: boolean;
    includeEntities?: boolean;
    keepJigsaws?: boolean;
    liquidSettings?: LiquidSettings;
}
export interface LessThanComparison {
    lessThan: number;
}
export interface LessThanOrEqualsComparison {
    lessThanOrEquals: number;
}
export interface MusicOptions {
    fade?: number;
    loop?: boolean;
    volume?: number;
}
export interface NotEqualsComparison {
    notEquals: boolean | number | string;
}
export interface PlayAnimationOptions {
    blendOutTime?: number;
    controller?: string;
    nextState?: string;
    players?: Player[];
    stopExpression?: string;
}
export interface PlayerAimAssistSettings {
    distance?: number;
    presetId: string;
    targetMode?: AimAssistTargetMode;
    viewAngle?: Vector2;
}
export interface PlayerBreakingBlockEventOptions {
    blockFilter?: BlockFilter;
    playerFilter?: EntityFilter;
}
export interface PlayerSoundOptions {
    location?: Vector3;
    loopCount?: number;
    pitch?: number;
    volume?: number;
}
export interface PlayerSwingEventOptions {
    heldItemOption?: HeldItemOption;
    swingSource?: EntitySwingSource;
}
export interface PlayerVisibilityRules extends EntityVisibilityRules {
    showHidden?: boolean;
    showSpectator?: boolean;
    showSpectatorToSpectator?: boolean;
}
export interface PoiDistancePair {
    distance: number;
    poi: PoiBlockInstance;
}
export interface PoiNameFilter {
    name: string;
}
export interface PoiTagFilter {
    tags: string[];
}
export interface PrimitiveShapeQueryOptions {
    attachedTo?: Entity;
    location?: Vector3;
    maxDistance?: number;
    minDistance?: number;
}
export interface ProgressKeyFrame {
    alpha: number;
    easingFunc?: EasingType;
    timeSeconds: number;
}
export interface ProjectileShootOptions {
    uncertainty?: number;
}
export interface RangeComparison {
    lowerBound: number;
    upperBound: number;
}
export interface RawMessage {
    rawtext?: RawMessage[];
    score?: RawMessageScore;
    text?: string;
    translate?: string;
    with?: string[] | RawMessage;
}
export interface RawMessageScore {
    name?: string;
    objective?: string;
}
export interface RawText {
    rawtext?: RawMessage[];
}
export interface RGB {
    blue: number;
    green: number;
    red: number;
}
export interface RGBA extends RGB {
    alpha: number;
}
export interface RotationKeyFrame {
    easingFunc?: EasingType;
    rotation: Vector3;
    timeSeconds: number;
}
export interface ScoreboardObjectiveDisplayOptions {
    objective: ScoreboardObjective;
    sortOrder?: ObjectiveSortOrder;
}
export interface ScriptEventMessageFilterOptions {
    namespaces: string[];
}
export interface SoundDefinitionDurationInfo {
    duration: number;
}
export interface SoundDefinitionFilter {
    artists?: string[];
    genres?: string[];
    maxDuration?: number;
    minDuration?: number;
    moods?: string[];
    tags?: Record<string, string[]>;
    titles?: string[];
}
export interface SoundDefinitionMusicInfo {
    artist?: string;
    genres?: string[];
    moods?: string[];
    title?: string;
}
export interface SpawnEntityOptions {
    initialPersistence?: boolean;
    initialRotation?: number;
    spawnEvent?: string;
}
export interface SplineAnimation {
    progressKeyFrames: ProgressKeyFrame[];
    rotationKeyFrames: RotationKeyFrame[];
}
export interface StructureCreateOptions {
    includeBlocks?: boolean;
    includeEntities?: boolean;
    saveMode?: StructureSaveMode;
}
export interface StructurePlaceOptions {
    animationMode?: StructureAnimationMode;
    animationSeconds?: number;
    includeBlocks?: boolean;
    includeEntities?: boolean;
    integrity?: number;
    integritySeed?: string;
    mirror?: StructureMirrorAxis;
    rotation?: StructureRotation;
    waterlogged?: boolean;
}
export interface TeleportOptions {
    checkForBlocks?: boolean;
    dimension?: Dimension;
    facingLocation?: Vector3;
    forceProvidedPositionOnDimensionChange?: boolean;
    keepVelocity?: boolean;
    rotation?: Vector2;
}
export interface TickingArea {
    boundingBox: BlockBoundingBox;
    chunkCount: number;
    dimension: Dimension;
    identifier: string;
    isFullyLoaded: boolean;
}
export interface TickingAreaOptions {
    dimension: Dimension;
    from: Vector3;
    to: Vector3;
}
export interface TimeMarkerOptions {
    name: string;
    period?: number;
    time: number;
}
export interface TitleDisplayOptions {
    fadeInDuration: number;
    fadeOutDuration: number;
    stayDuration: number;
    subtitle?: (RawMessage | string)[] | RawMessage | string;
}
export interface Vector2 {
    x: number;
    y: number;
}
export interface Vector3 {
    x: number;
    y: number;
    z: number;
}
export interface VectorXZ {
    x: number;
    z: number;
}
export interface WaypointTextureBounds {
    lowerBound: number;
    texture: CustomTexture | WaypointTexture;
    upperBound?: number;
}
export interface WaypointTextureSelector {
    textureBoundsList: WaypointTextureBounds[];
}
export interface WorldClockEventOptions {
    clock: string;
}
export interface WorldClockRegistrationOptions {
    timeMarkers?: TimeMarkerOptions[];
}
export interface WorldClockTimeMarkerEventOptions {
    clock: string;
    timeMarker?: string;
}
export interface WorldSoundOptions {
    isBroadcast?: boolean;
    loopCount?: number;
    pitch?: number;
    volume?: number;
}
export class BlockCustomComponentAlreadyRegisteredError extends Error {
    private constructor();
}
export class BlockCustomComponentReloadNewComponentError extends Error {
    private constructor();
}
export class BlockCustomComponentReloadNewEventError extends Error {
    private constructor();
}
export class BlockCustomComponentReloadVersionError extends Error {
    private constructor();
}
export class BookError extends Error {
    private constructor();
    readonly reason: BookErrorReason;
}
export class BookPageContentError extends Error {
    private constructor();
    readonly pageIndex: number;
    readonly reason: BookErrorReason;
}
export class CommandError extends Error {
    private constructor();
}
export class ContainerRulesError extends Error {
    private constructor();
    readonly reason: ContainerRulesErrorReason;
}
export class CustomCommandError extends Error {
    private constructor();
    readonly reason: CustomCommandErrorReason;
}
export class CustomComponentInvalidRegistryError extends Error {
    private constructor();
}
export class CustomComponentNameError extends Error {
    private constructor();
    readonly reason: CustomComponentNameErrorReason;
}
export class CustomDimensionAlreadyRegisteredError extends Error {
    private constructor();
}
export class CustomDimensionInvalidRegistryError extends Error {
    private constructor();
}
export class CustomDimensionNameError extends Error {
    private constructor();
}
export class CustomDimensionReloadNewDimensionError extends Error {
    private constructor();
}
export class EnchantmentLevelOutOfBoundsError extends Error {
    private constructor();
}
export class EnchantmentTypeNotCompatibleError extends Error {
    private constructor();
}
export class EnchantmentTypeUnknownIdError extends Error {
    private constructor();
}
export class EntitySpawnError extends Error {
    private constructor();
}
export class FogSettingsError extends Error {
    private constructor();
}
export class InvalidBlockComponentError extends Error {
    private constructor();
}
export class InvalidContainerError extends Error {
    private constructor();
}
export class InvalidContainerSlotError extends Error {
    private constructor();
}
export class InvalidEntityComponentError extends Error {
    private constructor();
}
export class InvalidEntityError extends Error {
    private constructor();
    readonly id: string;
    readonly type: string;
}
export class InvalidItemStackError extends Error {
    private constructor();
    readonly itemType: ItemType;
}
export class InvalidIteratorError extends Error {
    private constructor();
}
export class InvalidPotionDeliveryTypeError extends Error {
    private constructor();
}
export class InvalidPotionEffectTypeError extends Error {
    private constructor();
}
export class InvalidStructureError extends Error {
    private constructor();
}
export class InvalidWaypointError extends Error {
    private constructor();
}
export class InvalidWaypointTextureSelectorError extends Error {
    private constructor();
}
export class ItemCustomComponentAlreadyRegisteredError extends Error {
    private constructor();
}
export class ItemCustomComponentReloadNewComponentError extends Error {
    private constructor();
}
export class ItemCustomComponentReloadNewEventError extends Error {
    private constructor();
}
export class ItemCustomComponentReloadVersionError extends Error {
    private constructor();
}
export class LocationInUnloadedChunkError extends Error {
    private constructor();
}
export class LocationOutOfWorldBoundariesError extends Error {
    private constructor();
}
export class LocatorBarError extends Error {
    private constructor();
    readonly reason: LocatorBarErrorReason;
}
export class NamespaceNameError extends Error {
    private constructor();
    readonly reason: NamespaceNameErrorReason;
}
export class PlaceJigsawError extends Error {
    private constructor();
}
export class PrimitiveShapeError extends Error {
    private constructor();
}
export class RawMessageError extends Error {
    private constructor();
}
export class TickingAreaError extends Error {
    private constructor();
    readonly reason: TickingAreaErrorReason;
}
export class UnloadedChunksError extends Error {
    private constructor();
}
export class WorldClockAddTimeMarkerError extends Error {
    private constructor();
}
export class WorldClockInvalidRegistryError extends Error {
    private constructor();
}
export class WorldClockInvalidTimeMarkerError extends Error {
    private constructor();
}
export class WorldClockNotFoundError extends Error {
    private constructor();
}
export class WorldClockRegistrationError extends Error {
    private constructor();
}
export class WorldClockReloadNewWorldClockError extends Error {
    private constructor();
}
export class WorldClockReloadTimeMarkerError extends Error {
    private constructor();
}
export class WorldClockRemoveMinecraftTimeMarkerError extends Error {
    private constructor();
}
export class WorldClockRewindError extends Error {
    private constructor();
}
export class WorldClockTimeMarkerNotFoundError extends Error {
    private constructor();
}
export const HudElementsCount = 13;
export const HudVisibilityCount = 2;
export const MoonPhaseCount = 8;
export const TicksPerDay = 24000;
export const TicksPerSecond = 20;
export const system: System;
export const world: World;