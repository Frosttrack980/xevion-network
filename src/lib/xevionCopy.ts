import type { LangCode } from '@/lib/i18n';
import type { XevionMilestone, XevionRankId } from '@/lib/xevionProgression';

export interface XevionCopyPack {
  cmd_kicker: string;
  cmd_welcome: string;
  cmd_sub: string;
  cmd_treasury_label: string;
  cmd_node_status: string;
  cmd_node_live: string;
  cmd_node_standby: string;
  cmd_daily_pulse: string;
  cmd_pulse_ready: string;
  cmd_pulse_done: string;
  cmd_wheel_ready: string;
  cmd_wheel_done: string;
  cmd_evolution_title: string;
  cmd_evolution_level: string;
  cmd_xp_to_next: string;
  cmd_max_rank: string;
  cmd_quick_hub: string;
  cmd_open_node: string;
  cmd_open_vault: string;
  cmd_open_arena: string;
  cmd_open_network: string;
  cmd_announcements_title: string;
  cmd_announcements_sub: string;
  node_title: string;
  node_sub: string;
  node_tab_core: string;
  node_tab_tiers: string;
  node_tab_guide: string;
  node_capacity: string;
  node_daily_projection: string;
  node_protocol_title: string;
  node_protocol_p1: string;
  node_protocol_p2: string;
  vault_title: string;
  vault_sub: string;
  vault_tab_overview: string;
  vault_tab_ledger: string;
  vault_tab_actions: string;
  vault_fund: string;
  vault_convert: string;
  vault_transfer: string;
  arena_title: string;
  arena_sub: string;
  arena_tab_quests: string;
  arena_tab_dice: string;
  arena_tab_ranks: string;
  arena_daily_checkin: string;
  arena_pulse_wheel: string;
  arena_milestones_title: string;
  arena_milestones_sub: string;
  dice_title: string;
  dice_preview_badge: string;
  dice_preview_notice: string;
  dice_choose_target: string;
  dice_low: string;
  dice_high: string;
  dice_exact: string;
  dice_roll_btn: string;
  dice_rolling: string;
  dice_win_chance: string;
  dice_last_roll: string;
  dice_hit: string;
  dice_miss: string;
  dice_rules_title: string;
  dice_rules_desc: string;
  dice_recent_rolls: string;
  dice_no_rolls: string;
  network_title: string;
  network_sub: string;
  settings_node_identity: string;
  settings_hub_desc: string;
  faq_search_placeholder: string;
  faq_cat_all: string;
  faq_cat_mining: string;
  faq_cat_funding: string;
  faq_cat_exchange: string;
  faq_cat_rewards: string;
  faq_no_results: string;
  faq_clear_search: string;
  faq_need_help_title: string;
  faq_need_help_desc: string;
  notif_cat_all: string;
  notif_cat_unread: string;
  notif_cat_tx: string;
  notif_cat_updates: string;
  notif_empty_filtered: string;
  notif_select_prompt: string;
  notif_unread_label: string;
  support_timeline_title: string;
  support_empty_title: string;
  support_empty_desc: string;
  support_you_label: string;
  dep_step_wallet: string;
  dep_step_amount: string;
  dep_step_transfer: string;
  dep_address_title: string;
  dep_address_demo: string;
  dep_qr_caption: string;
  wd_eligibility_title: string;
  wd_use_connected: string;
  wd_withdrawable_cap: string;
  wd_summary_title: string;
  swap_rate_ticket: string;
  tasks_filter_all: string;
  tasks_filter_ready: string;
  tasks_filter_done: string;
  tasks_empty_filtered: string;
  rewards_cycle_title: string;
  rewards_next_unlock: string;
  ref_how_step1: string;
  ref_how_step2: string;
  ref_how_step3: string;
  node_telemetry_window: string;
  ranks: Record<XevionRankId, string>;
  milestones: Record<XevionMilestone['id'], string>;
}

const EN_COPY: XevionCopyPack = {
  cmd_kicker: 'Ecosystem Command',
  cmd_welcome: 'Welcome back, {name}',
  cmd_sub: 'Telemetry, vault liquidity, and progression in one console.',
  cmd_treasury_label: 'Total Treasury',
  cmd_node_status: 'Node Telemetry',
  cmd_node_live: 'Streaming Live',
  cmd_node_standby: 'Wallet Standby',
  cmd_daily_pulse: 'Daily Pulse',
  cmd_pulse_ready: 'Ready to claim',
  cmd_pulse_done: 'Claimed today',
  cmd_wheel_ready: 'Spin ready',
  cmd_wheel_done: 'Daily spun',
  cmd_evolution_title: 'Evolution Rank',
  cmd_evolution_level: 'Tier {level}',
  cmd_xp_to_next: '{xp} XP to {next}',
  cmd_max_rank: 'Apex tier reached',
  cmd_quick_hub: 'Core Modules',
  cmd_open_node: 'Compute Node',
  cmd_open_vault: 'Open Vault',
  cmd_open_arena: 'Arena & Quests',
  cmd_open_network: 'Syndicate',
  cmd_announcements_title: 'Network Dispatches',
  cmd_announcements_sub: 'Inbox alerts & protocol updates',
  node_title: 'Compute Node',
  node_sub: 'Autonomous 24/7 telemetry & rig evolution',
  node_tab_core: 'Telemetry Core',
  node_tab_tiers: 'Rig Tiers',
  node_tab_guide: 'Protocol',
  node_capacity: 'Session Rate',
  node_daily_projection: 'Est. 24h Yield',
  node_protocol_title: 'How XEVION Mining Operates',
  node_protocol_p1: 'Your compute node accrues AVX continuously whenever a TON wallet is bound to your account.',
  node_protocol_p2: 'Upgrading to a higher rig tier permanently increases hourly output without altering past earnings.',
  vault_title: 'Digital Vault',
  vault_sub: 'Balances, funding, conversions & ledger',
  vault_tab_overview: 'Balances',
  vault_tab_ledger: 'Ledger',
  vault_tab_actions: 'Operations',
  vault_fund: 'Fund TON',
  vault_convert: 'Convert',
  vault_transfer: 'Transfer',
  arena_title: 'XEVION Arena',
  arena_sub: 'Missions, daily streaks, milestones & protocol games',
  arena_tab_quests: 'Missions',
  arena_tab_dice: 'Dice Preview',
  arena_tab_ranks: 'Evolution',
  arena_daily_checkin: 'Streak Vault',
  arena_pulse_wheel: 'Pulse Wheel',
  arena_milestones_title: 'Ecosystem Milestones',
  arena_milestones_sub: 'Derived from verified account activity',
  dice_title: 'XEVION Dice',
  dice_preview_badge: 'Preview Mode',
  dice_preview_notice: 'Interactive simulation only — balances are never altered client-side. Server RNG & escrow settlement planned for backend phase.',
  dice_choose_target: 'Select Outcome Window',
  dice_low: 'Low (1–3)',
  dice_high: 'High (4–6)',
  dice_exact: 'Exact Face',
  dice_roll_btn: 'Roll Protocol Die',
  dice_rolling: 'Rolling...',
  dice_win_chance: 'Hit Probability',
  dice_last_roll: 'Last Roll',
  dice_hit: 'Target Matched',
  dice_miss: 'Missed Target',
  dice_rules_title: 'Transparent Mechanics',
  dice_rules_desc: 'Fair 6-sided distribution (16.67% per face; 50.0% for Low/High). Production payouts will use server-verified seeds and daily cap limits.',
  dice_recent_rolls: 'Session Log',
  dice_no_rolls: 'Roll the die to inspect animation and probability.',
  network_title: 'Syndicate Network',
  network_sub: 'Expand the mesh & track verified node rewards',
  settings_node_identity: 'Node Identity',
  settings_hub_desc: 'Operator profile, wallet custody, preferences & protocol help',
  faq_search_placeholder: 'Search protocol, TON, swap, rewards...',
  faq_cat_all: 'All Topics',
  faq_cat_mining: 'Node & Plans',
  faq_cat_funding: 'Deposits & Wallet',
  faq_cat_exchange: 'Convert & Withdraw',
  faq_cat_rewards: 'Rewards & Mesh',
  faq_no_results: 'No matching entries found',
  faq_clear_search: 'Reset filter',
  faq_need_help_title: 'Protocol Support & Quick Links',
  faq_need_help_desc: 'Navigate straight to an ecosystem tool or open a ticket.',
  notif_cat_all: 'All',
  notif_cat_unread: 'Unread',
  notif_cat_tx: 'Transfers',
  notif_cat_updates: 'Updates',
  notif_empty_filtered: 'No dispatches match this filter.',
  notif_select_prompt: 'Select any dispatch on the left to read full protocol telemetry and actions.',
  notif_unread_label: 'unread',
  support_timeline_title: 'Operator Thread',
  support_empty_title: 'No open dispatches yet',
  support_empty_desc: 'Write your question in the composer to open a tracked conversation with XEVION Support.',
  support_you_label: 'You',
  dep_step_wallet: 'Bind Wallet',
  dep_step_amount: 'Select Amount',
  dep_step_transfer: 'Sign & Verify',
  dep_address_title: 'Receiving TON Address',
  dep_address_demo: 'Live treasury address activates once deployed with a configured TON endpoint.',
  dep_qr_caption: 'Scan in Tonkeeper or sign directly with your connected wallet',
  wd_eligibility_title: 'Clearance Telemetry',
  wd_use_connected: 'Use connected',
  wd_withdrawable_cap: 'Withdrawable',
  wd_summary_title: 'Transfer Rules',
  swap_rate_ticket: 'Execution Quote',
  tasks_filter_all: 'All',
  tasks_filter_ready: 'Active',
  tasks_filter_done: 'Completed',
  tasks_empty_filtered: 'No missions in this view.',
  rewards_cycle_title: '7-Day Reward Cadence',
  rewards_next_unlock: 'Next Tier',
  ref_how_step1: 'Copy & share invite',
  ref_how_step2: 'Peer links TON wallet',
  ref_how_step3: 'Earn 15% TON bonus',
  node_telemetry_window: '24h Accrual Cycle',
  ranks: {
    initiate: 'Initiate',
    operator: 'Operator',
    architect: 'Architect',
    vanguard: 'Vanguard',
    sovereign: 'Apex Sovereign',
  },
  milestones: {
    wallet_linked: 'TON Identity Bound',
    first_yield: 'First Mining Yield',
    streak_3: '3-Day Pulse Streak',
    streak_7: '7-Day Mastery',
    rig_evolved: 'Rig Tier Evolved',
    daily_spin: 'Pulse Wheel Activated',
  },
};

const RU_COPY: XevionCopyPack = {
  ...EN_COPY,
  cmd_kicker: 'Командный центр',
  cmd_welcome: 'С возвращением, {name}',
  cmd_sub: 'Телеметрия, ликвидность хранилища и прогресс в одной консоли.',
  cmd_treasury_label: 'Баланс хранилища',
  cmd_node_status: 'Телеметрия узла',
  cmd_node_live: 'Активный поток',
  cmd_node_standby: 'Ожидание кошелька',
  cmd_daily_pulse: 'Ежедневный пульс',
  cmd_pulse_ready: 'Доступно',
  cmd_pulse_done: 'Получено',
  cmd_wheel_ready: 'Спин готов',
  cmd_wheel_done: 'Использован',
  cmd_evolution_title: 'Ранг эволюции',
  cmd_evolution_level: 'Уровень {level}',
  cmd_xp_to_next: '{xp} XP до {next}',
  cmd_max_rank: 'Высший ранг достигнут',
  cmd_quick_hub: 'Модули системы',
  cmd_open_node: 'Узел майнинга',
  cmd_open_vault: 'Хранилище',
  cmd_open_arena: 'Арена и квесты',
  cmd_open_network: 'Синдикат',
  cmd_announcements_title: 'Сводки сети',
  cmd_announcements_sub: 'Уведомления и обновления протокола',
  node_title: 'Вычислительный узел',
  node_sub: 'Автономная телеметрия 24/7 и эволюция уровней',
  node_tab_core: 'Ядро узла',
  node_tab_tiers: 'Тарифы',
  node_tab_guide: 'Протокол',
  node_capacity: 'Скорость сессии',
  node_daily_projection: 'Доход за 24ч',
  node_protocol_title: 'Принцип работы XEVION',
  node_protocol_p1: 'Вычислительный узел начисляет AVX непрерывно, пока TON-кошелёк привязан к аккаунту.',
  node_protocol_p2: 'Переход на более высокий тариф навсегда повышает почасовую мощность узла.',
  vault_title: 'Цифровое хранилище',
  vault_sub: 'Балансы, пополнение, обмен и журнал',
  vault_tab_overview: 'Балансы',
  vault_tab_ledger: 'Журнал',
  vault_tab_actions: 'Операции',
  vault_fund: 'Пополнить TON',
  vault_convert: 'Обмен',
  vault_transfer: 'Вывод',
  arena_title: 'Арена XEVION',
  arena_sub: 'Миссии, серии, достижения и протокол игр',
  arena_tab_quests: 'Миссии',
  arena_tab_dice: 'Кубик (Демо)',
  arena_tab_ranks: 'Эволюция',
  arena_daily_checkin: 'Сейф серии',
  arena_pulse_wheel: 'Колесо пульса',
  arena_milestones_title: 'Достижения экосистемы',
  arena_milestones_sub: 'Рассчитаны на основе подтверждённой активности',
  dice_title: 'XEVION Кубик',
  dice_preview_badge: 'Демо-режим',
  dice_preview_notice: 'Интерактивный предпросмотр — балансы не изменяются на клиенте. Серверный RNG планируется на следующем этапе.',
  dice_choose_target: 'Выберите прогноз',
  dice_low: 'Малые (1–3)',
  dice_high: 'Большие (4–6)',
  dice_exact: 'Точное число',
  dice_roll_btn: 'Бросить кубик',
  dice_rolling: 'Бросок...',
  dice_win_chance: 'Шанс успеха',
  dice_last_roll: 'Результат',
  dice_hit: 'Совпадение',
  dice_miss: 'Мимо',
  dice_rules_title: 'Прозрачные правила',
  dice_rules_desc: 'Честный шестигранный кубик (16.67% на грань; 50.0% на Малые/Большие). В продакшене используется серверная проверка.',
  dice_recent_rolls: 'Лог сессии',
  dice_no_rolls: 'Сделайте бросок для проверки анимации и вероятностей.',
  network_title: 'Сеть синдиката',
  network_sub: 'Расширяйте сеть и отслеживайте награды',
  settings_node_identity: 'Профиль узла',
  settings_hub_desc: 'Профиль оператора, кошелёк, настройки и помощь',
  faq_search_placeholder: 'Поиск по базе знаний, TON, обмену...',
  faq_cat_all: 'Все темы',
  faq_cat_mining: 'Узел и тарифы',
  faq_cat_funding: 'Пополнение и кошелёк',
  faq_cat_exchange: 'Обмен и вывод',
  faq_cat_rewards: 'Награды и сеть',
  faq_no_results: 'Совпадений не найдено',
  faq_clear_search: 'Сбросить поиск',
  faq_need_help_title: 'Быстрый переход и поддержка',
  faq_need_help_desc: 'Откройте нужный модуль или напишите в службу поддержки.',
  notif_cat_all: 'Все',
  notif_cat_unread: 'Непрочитанные',
  notif_cat_tx: 'Операции',
  notif_cat_updates: 'События',
  notif_empty_filtered: 'В этой категории нет уведомлений.',
  notif_select_prompt: 'Выберите уведомление слева, чтобы просмотреть подробности.',
  notif_unread_label: 'не прочит.',
  support_timeline_title: 'История обращений',
  support_empty_title: 'Обращений пока нет',
  support_empty_desc: 'Отправьте сообщение через форму справа и отслеживайте ответ здесь.',
  support_you_label: 'Оператор',
  dep_step_wallet: 'Кошелёк',
  dep_step_amount: 'Сумма / Тариф',
  dep_step_transfer: 'Подтверждение',
  dep_address_title: 'Адрес приёма TON',
  dep_address_demo: 'Боевой адрес казначейства активируется после настройки TON-кошелька проекта.',
  dep_qr_caption: 'Отсканируйте в Tonkeeper или подпишите транзакцию ниже',
  wd_eligibility_title: 'Доступность вывода',
  wd_use_connected: 'Подставить свой',
  wd_withdrawable_cap: 'Доступно к выводу',
  wd_summary_title: 'Условия заявки',
  swap_rate_ticket: 'Детали котировки',
  tasks_filter_all: 'Все',
  tasks_filter_ready: 'Доступные',
  tasks_filter_done: 'Выполненные',
  tasks_empty_filtered: 'Нет заданий для выбранного фильтра.',
  rewards_cycle_title: '7-дневный цикл наград',
  rewards_next_unlock: 'Следующий день',
  ref_how_step1: 'Поделитесь ссылкой',
  ref_how_step2: 'Друг подключит кошелёк',
  ref_how_step3: 'Бонус 15% в TON',
  node_telemetry_window: '24ч цикл начислений',
  ranks: {
    initiate: 'Инициатор',
    operator: 'Оператор',
    architect: 'Архитектор',
    vanguard: 'Авангард',
    sovereign: 'Апекс-Суверен',
  },
  milestones: {
    wallet_linked: 'TON-кошелёк привязан',
    first_yield: 'Первый добытый AVX',
    streak_3: 'Серия 3 дня',
    streak_7: 'Мастерство 7 дней',
    rig_evolved: 'Узел улучшен',
    daily_spin: 'Колесо запущено',
  },
};

const ES_COPY: XevionCopyPack = {
  ...EN_COPY,
  cmd_kicker: 'Centro de Comando',
  cmd_welcome: 'Bienvenido, {name}',
  cmd_sub: 'Telemetría, liquidez de bóveda y evolución en una sola consola.',
  cmd_treasury_label: 'Tesorería Total',
  cmd_node_status: 'Telemetría del Nodo',
  cmd_node_live: 'Flujo Activo',
  cmd_node_standby: 'Esperando Wallet',
  cmd_daily_pulse: 'Pulso Diario',
  cmd_pulse_ready: 'Listo para reclamar',
  cmd_pulse_done: 'Reclamado hoy',
  cmd_wheel_ready: 'Giro listo',
  cmd_wheel_done: 'Ya girado hoy',
  cmd_evolution_title: 'Rango de Evolución',
  cmd_evolution_level: 'Nivel {level}',
  cmd_xp_to_next: '{xp} XP para {next}',
  cmd_max_rank: 'Nivel máximo alcanzado',
  cmd_quick_hub: 'Módulos Core',
  cmd_open_node: 'Nodo Minero',
  cmd_open_vault: 'Abrir Bóveda',
  cmd_open_arena: 'Arena y Misiones',
  cmd_open_network: 'Red Sindicato',
  cmd_announcements_title: 'Avisos de Red',
  cmd_announcements_sub: 'Alertas y novedades del protocolo',
  node_title: 'Nodo de Cómputo',
  node_sub: 'Telemetría autónoma 24/7 y evolución de potencia',
  node_tab_core: 'Núcleo',
  node_tab_tiers: 'Niveles',
  node_tab_guide: 'Protocolo',
  vault_title: 'Bóveda Digital',
  vault_sub: 'Saldos, depósitos, conversiones y registro',
  vault_tab_overview: 'Saldos',
  vault_tab_ledger: 'Registro',
  vault_tab_actions: 'Operaciones',
  vault_fund: 'Depositar TON',
  vault_convert: 'Convertir',
  vault_transfer: 'Retirar',
  arena_title: 'Arena XEVION',
  arena_sub: 'Misiones, rachas, logros y vista previa de juegos',
  arena_tab_quests: 'Misiones',
  arena_tab_dice: 'Dado (Vista Previa)',
  arena_tab_ranks: 'Evolución',
  arena_daily_checkin: 'Bóveda de Racha',
  arena_pulse_wheel: 'Ruleta Pulso',
  dice_title: 'XEVION Dice',
  dice_preview_badge: 'Vista Previa',
  dice_roll_btn: 'Lanzar Dado',
  network_title: 'Red Sindicato',
  network_sub: 'Expande tu red y sigue recompensas verificadas',
  faq_search_placeholder: 'Buscar en protocolo, TON, retiro...',
  faq_cat_all: 'Todo',
  faq_cat_mining: 'Nodo y Planes',
  faq_cat_funding: 'Depósitos y Wallet',
  faq_cat_exchange: 'Cambio y Retiro',
  faq_cat_rewards: 'Premios y Red',
  faq_no_results: 'Sin resultados',
  faq_clear_search: 'Limpiar',
  notif_cat_all: 'Todo',
  notif_cat_unread: 'Sin leer',
  notif_cat_tx: 'Movimientos',
  notif_cat_updates: 'Avisos',
  tasks_filter_all: 'Todas',
  tasks_filter_ready: 'Activas',
  tasks_filter_done: 'Completadas',
};

const OTHER_PACKS: Partial<Record<LangCode, Partial<XevionCopyPack>>> = {
  fr: {
    cmd_kicker: 'Centre de Commande',
    cmd_welcome: 'Bon retour, {name}',
    cmd_open_node: 'Nœud de Calcul',
    cmd_open_vault: 'Coffre',
    cmd_open_arena: 'Arène & Quêtes',
    cmd_open_network: 'Réseau',
    node_title: 'Nœud de Calcul',
    vault_title: 'Coffre Numérique',
    arena_title: 'Arène XEVION',
    network_title: 'Réseau Syndicat',
  },
  de: {
    cmd_kicker: 'Kommandozentrale',
    cmd_welcome: 'Willkommen zurück, {name}',
    cmd_open_node: 'Rechenknoten',
    cmd_open_vault: 'Tresor',
    cmd_open_arena: 'Arena & Missionen',
    cmd_open_network: 'Netzwerk',
    node_title: 'Rechenknoten',
    vault_title: 'Digitaler Tresor',
    arena_title: 'XEVION Arena',
    network_title: 'Syndikat-Netzwerk',
  },
  'pt-BR': {
    cmd_kicker: 'Centro de Comando',
    cmd_welcome: 'Bem-vindo, {name}',
    cmd_open_node: 'Nó de Mineração',
    cmd_open_vault: 'Cofre',
    cmd_open_arena: 'Arena e Missões',
    cmd_open_network: 'Rede',
    node_title: 'Nó de Computação',
    vault_title: 'Cofre Digital',
    arena_title: 'Arena XEVION',
    network_title: 'Rede Sindicato',
  },
  tr: {
    cmd_kicker: 'Komuta Merkezi',
    cmd_welcome: 'Tekrar hoş geldin, {name}',
    cmd_open_node: 'Düğüm Çekirdeği',
    cmd_open_vault: 'Kasa',
    cmd_open_arena: 'Arena ve Görevler',
    cmd_open_network: 'Ağ',
    node_title: 'İşlem Düğümü',
    vault_title: 'Dijital Kasa',
    arena_title: 'XEVION Arena',
    network_title: 'Sendika Ağı',
  },
  uk: {
    cmd_kicker: 'Командний центр',
    cmd_welcome: 'З поверненням, {name}',
    cmd_open_node: 'Обчислювальний вузол',
    cmd_open_vault: 'Сховище',
    cmd_open_arena: 'Арена та квести',
    cmd_open_network: 'Мережа',
    node_title: 'Обчислювальний вузол',
    vault_title: 'Цифрове сховище',
    arena_title: 'Арена XEVION',
    network_title: 'Мережа Синдикату',
  },
  id: {
    cmd_kicker: 'Pusat Komando',
    cmd_welcome: 'Selamat datang kembali, {name}',
    cmd_open_node: 'Node Komputasi',
    cmd_open_vault: 'Brankas',
    cmd_open_arena: 'Arena & Misi',
    cmd_open_network: 'Jaringan',
    node_title: 'Node Komputasi',
    vault_title: 'Brankas Digital',
    arena_title: 'Arena XEVION',
    network_title: 'Jaringan Sindikat',
  },
  vi: {
    cmd_kicker: 'Trung tâm Điều hành',
    cmd_welcome: 'Chào mừng trở lại, {name}',
    cmd_open_node: 'Nút Tính toán',
    cmd_open_vault: 'Kho Lưu trữ',
    cmd_open_arena: 'Đấu trường & Nhiệm vụ',
    cmd_open_network: 'Mạng lưới',
    node_title: 'Nút Tính toán',
    vault_title: 'Kho Kỹ thuật số',
    arena_title: 'Đấu trường XEVION',
    network_title: 'Mạng lưới Liên minh',
  },
  hi: {
    cmd_kicker: 'कमांड सेंटर',
    cmd_welcome: 'वापसी पर स्वागत है, {name}',
    cmd_open_node: 'कंप्यूट नोड',
    cmd_open_vault: 'वॉल्ट',
    cmd_open_arena: 'एरीना और मिशन',
    cmd_open_network: 'नेटवर्क',
    node_title: 'कंप्यूट नोड',
    vault_title: 'डिजिटल वॉल्ट',
    arena_title: 'XEVION एरीना',
    network_title: 'सिंडिकेट नेटवर्क',
  },
  bn: {
    cmd_kicker: 'কমান্ড সেন্টার',
    cmd_welcome: 'স্বাগতম, {name}',
    cmd_open_node: 'কম্পিউট নোড',
    cmd_open_vault: 'ভল্ট',
    cmd_open_arena: 'অ্যারেনা ও মিশন',
    cmd_open_network: 'নেটওয়ার্ক',
    node_title: 'কম্পিউট নোড',
    vault_title: 'ডিজিটাল ভল্ট',
    arena_title: 'XEVION অ্যারেনা',
    network_title: 'সিন্ডিকেট নেটওয়ার্ক',
  },
};

export function getXevionCopy(lang: LangCode): XevionCopyPack {
  if (lang === 'en') return EN_COPY;
  if (lang === 'ru') return RU_COPY;
  if (lang === 'es') return ES_COPY;
  const overrides = OTHER_PACKS[lang];
  return overrides ? { ...EN_COPY, ...overrides } : EN_COPY;
}
