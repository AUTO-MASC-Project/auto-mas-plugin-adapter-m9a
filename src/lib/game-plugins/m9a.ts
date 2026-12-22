import type { PluginFiles } from '@auto-mas/plugin-sdk/server/files'
import type { AdapterSpec } from '@auto-mas/plugin-sdk/server/adapters'
import { planRun, type MaaRunInput } from '../../shared/maa/project.ts'
import type { MaaTaskQueueItem } from '../../shared/maa/task-queue.ts'
import type { Input } from '@auto-mas/plugin-sdk/server/ui'
import { maaFlavorRuntime, matchesSelection, taskForEntry, type MaaProject } from '../../shared/game-plugins/maafw-flavor.ts'
import { optionalText } from '../../shared/game-plugins/native.ts'
import { maaOptionSources } from '../../shared/maa/form-options.ts'

const lifecycle = new Set(['StartUp', 'SwitchAccount', 'Close1999'])
const needsNavigation = new Set(['8bit', 'CritterCrash', 'MusesBoxStartParty', 'PreStormProtocolStart', 'CompleteInduction'])
const githubPattern = /(?:^|[/:])MAA1999\/M9A(?:\.git)?\/?$/iu
/** Long running tasks get an hour by default, as in the original. */
const longTasks = new Set(['Limbo', 'Lucidscape'])
const redeem = '自定义兑换码'
const redeemInput = '兑换码'

export function m9aAccountTask(entry: string) {
  return !lifecycle.has(entry) && !needsNavigation.has(entry)
}

function declaredInput(project: MaaProject, option: string, input: string) {
  const definition = project.options.get(option)
  if (definition?.type !== 'input' || !Array.isArray(definition.inputs)) return undefined
  return definition.inputs.find(field => field?.name === input && field.password !== true && field.pipeline_type === 'string')
}

export function m9aInput(project: MaaProject, input: MaaRunInput, account: Input, managedGame = false): MaaRunInput {
  if (project.name.trim().toLowerCase() !== 'm9a' && !githubPattern.test(project.github?.trim() ?? '')) throw new Error('请选择 M9A 官方项目的 ProjectInterface V2 文件')
  const selection = planRun(project, { ...input, requiredOptions: undefined })
  const tasks = selection.tasks.filter(task => m9aAccountTask(task.entry))
  if ((input.taskQueue || Array.isArray(account.tasks) && account.tasks.length) && tasks.length !== selection.tasks.length) {
    throw new Error('M9A 账号队列包含由专项自动安排或需要交互的任务')
  }
  if (!tasks.length) throw new Error('M9A 队列没有可执行任务，请添加至少一个支持无人值守的上游任务')
  const selected: MaaTaskQueueItem[] = tasks.map(task => task.instance ?? { name: task.name })
  const options = { ...input.options }

  if (tasks.some(task => task.entry === 'redeem_code') && declaredInput(project, redeem, redeemInput)?.default === '占位') {
    const aliases = options[redeem] as Record<string, string> | undefined
    const code = aliases?.[redeemInput]
    if (code === undefined || code === '占位') options[redeem] = { ...aliases, [redeemInput]: '' }
  }

  const switchNames = new Set(selection.tasks.filter(task => task.entry === 'SwitchAccount').map(task => {
    const key = taskForEntry(project, selection, 'SwitchAccount')?.option?.find(name => declaredInput(project, name, '账号'))
    const value = key && (task.instance?.options?.[key] as Record<string, string> | undefined)?.账号 || key && (input.options?.[key] as Record<string, string> | undefined)?.账号
    return typeof value === 'string' ? value.trim() : ''
  }).filter(Boolean))
  if (switchNames.size > 1) throw new Error('M9A 队列包含多个不同的切换账号任务，请按账号拆分为不同的账号配置')
  const switchTask = taskForEntry(project, selection, 'SwitchAccount')
  const switchOption = switchTask?.option?.find(key => {
    const option = project.options.get(key)
    return option && matchesSelection(option, selection) && declaredInput(project, key, '账号')
  })
  const manualSwitch = selection.tasks.some(task => task.entry === 'SwitchAccount')
  const savedAccount = switchOption && (options[switchOption] as Record<string, string> | undefined)?.账号
  const nickname = optionalText(account, 'officialAccount') || (manualSwitch ? savedAccount?.trim() : '')
  if (nickname && selection.resource.name !== '官服') throw new Error('M9A 自动切换账号需要官服资源')
  if (nickname && (!switchTask || !switchOption)) throw new Error('当前 M9A 项目与控制方式未提供官服切号任务')

  const start = taskForEntry(project, selection, 'StartUp')
  const close = taskForEntry(project, selection, 'Close1999')
  if (nickname && switchTask && switchOption) {
    options[switchOption] = { ...options[switchOption] as Record<string, string> | undefined, 账号: nickname }
    selected.unshift({ name: switchTask.name })
  }
  if (start) selected.unshift({ name: start.name })
  if (close && !managedGame) selected.push({ name: close.name })
  const limits = { ...input.taskTimeLimits }
  for (const task of project.tasks) {
    const origin = (task as { origin?: string }).origin ?? task.name
    if (longTasks.has(task.entry) && !Object.hasOwn(limits, origin)) limits[origin] = 60
  }
  const decorated = { ...input, taskTimeLimits: limits, abortEntries: ['SwitchAccount'], nonFatalEntries: ['Close1999'], controller: selection.controller.name, resource: selection.resource.name, options,
    tasks: selected.map(task => task.name), taskQueue: input.taskQueue && selected }
  planRun(project, decorated)
  return decorated
}

export function createM9a(files: PluginFiles): AdapterSpec {
  return {
    id: 'm9a', title: '重返未来：1999 · M9A', group: '游戏专项',
    isolation: { mode: 'copy' },
    links: [{ label: '脚本程序', href: '/environment?tab=installations' }],
    exceptions: [{
      kind: 'ui.editor',
      summary: '任务实例队列由插件自带的编辑器编辑',
      reason: '任务实例可以重复添加，每项都有自己的显示名和 ProjectInterface 选项，声明式字段表达不了这种列表。',
      scope: ['taskQueue'],
    }],
    description: '运行 M9A 项目，按上游控制方式安排启动、官服切号与关闭任务。PC 端可关联游戏配置由宿主启动，或先自行打开游戏。',
    ...maaFlavorRuntime(files, 'm9a', m9aInput, [
      { key: 'officialAccount', label: '官服切换目标账号（可选）', level: 2, section: '登录凭证', hint: 'M9A 切号任务使用的账号名，仅官服资源生效。' },
    ]),
    optionSources: maaOptionSources('m9a', m9aAccountTask),
  }
}
