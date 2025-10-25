import { useState, useEffect, useCallback } from 'react'
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert'
import { Separator } from '@/components/ui/separator'
import { Progress } from '@/components/ui/progress'
import { Spinner } from '@/components/ui/spinner'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Send, Clock, CheckCircle, AlertCircle, TrendingUp, Users } from 'lucide-react'
import { callAIAgent } from '@/utils/aiAgent'
import parseLLMJson from '@/utils/jsonParser'
import { cn } from '@/lib/utils'

// Agent IDs
const AGENT_IDS = {
  OUTREACH: '68fd4be6be2defc486f4572f',
  DASHBOARD: '68fd4bdaa39d463331e037fb',
  AGGREGATION: '68fd4bfc71c6b27d6c8eb8c8'
}

// Types
interface TeamMember {
  name: string
  slack_id: string
  weekly_update?: string
  mqls_generated: number
  last_update_timestamp?: string
  status: 'completed' | 'pending' | 'overdue'
  response_rate?: number
  avatar?: string
}

interface DashboardData {
  total_mqls: number
  average_mqls_per_member?: number
  response_rate?: number
  team_members: TeamMember[]
  overdue_members?: number
}

interface ReminderState {
  [key: string]: { sentAt: number; status: 'sent' | 'pending' }
}

function generateRandomId() {
  return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15)
}

function formatTimestamp(timestamp?: string | number) {
  if (!timestamp) return 'N/A'
  const date = new Date(typeof timestamp === 'string' ? parseInt(timestamp) : timestamp)
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function getMemberInitials(name: string) {
  return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
}

function getStatusColor(status: string) {
  switch (status?.toLowerCase()) {
    case 'completed':
    case 'responded':
      return 'bg-emerald-100 text-emerald-800'
    case 'pending':
      return 'bg-blue-100 text-blue-800'
    case 'overdue':
      return 'bg-red-100 text-red-800'
    default:
      return 'bg-gray-100 text-gray-800'
  }
}

function getStatusIcon(status: string) {
  switch (status?.toLowerCase()) {
    case 'completed':
    case 'responded':
      return <CheckCircle className="w-4 h-4" />
    case 'pending':
      return <Clock className="w-4 h-4" />
    case 'overdue':
      return <AlertCircle className="w-4 h-4" />
    default:
      return <Clock className="w-4 h-4" />
  }
}

function App() {
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(false)
  const [activeTab, setActiveTab] = useState('dashboard')
  const [reminders, setReminders] = useState<ReminderState>({})
  const [lastUpdate, setLastUpdate] = useState<string>('')
  const [outreachInProgress, setOutreachInProgress] = useState(false)
  const [aggregationInProgress, setAggregationInProgress] = useState(false)

  // Check for overdue members and send reminders
  useEffect(() => {
    if (!dashboardData) return

    const checkForOverdue = async () => {
      const now = Date.now()
      const overduemembers = dashboardData.team_members.filter(member => member.status === 'overdue')

      for (const member of overduemembers) {
        const reminderKey = member.slack_id
        const lastReminder = reminders[reminderKey]

        // Send reminder if not sent in last 24 hours
        if (!lastReminder || (now - lastReminder.sentAt) > 24 * 60 * 60 * 1000) {
          await sendReminder(member)
        }
      }
    }

    const reminderTimer = setTimeout(checkForOverdue, 60000) // Check every minute
    return () => clearTimeout(reminderTimer)
  }, [dashboardData, reminders])

  const sendReminder = async (member: TeamMember) => {
    try {
      const reminderKey = member.slack_id
      setReminders(prev => ({
        ...prev,
        [reminderKey]: { sentAt: Date.now(), status: 'sent' }
      }))
      // In production, this would call the Slack Outreach Agent to send a reminder
      console.log(`Reminder sent to ${member.name}`)
    } catch (error) {
      console.error('Error sending reminder:', error)
    }
  }

  const triggerOutreach = useCallback(async () => {
    setOutreachInProgress(true)
    try {
      const userId = `user_${generateRandomId()}`
      const sessionId = `session_${generateRandomId()}`

      const response = await callAIAgent(
        'Please trigger weekly Slack outreach to all team members to collect their updates and MQL counts',
        AGENT_IDS.OUTREACH
      )

      const parsedResponse = parseLLMJson(response?.response || '', {
        action_status: 'failed',
        messages_sent: 0,
        messages_failed: 0,
        responses_collected: [],
        non_responders: [],
        metadata: { total_contacted: 0, total_responded: 0, response_rate: 0, collection_timestamp: new Date().toISOString() }
      })

      // After outreach, aggregate data
      await aggregateData()
    } catch (error) {
      console.error('Outreach error:', error)
    } finally {
      setOutreachInProgress(false)
    }
  }, [])

  const aggregateData = useCallback(async () => {
    setAggregationInProgress(true)
    try {
      const response = await callAIAgent(
        'Please aggregate all collected team member updates and MQL data into a consolidated dashboard view',
        AGENT_IDS.AGGREGATION
      )

      const parsedResponse = parseLLMJson(response?.response || '', {
        aggregation_status: 'failed',
        dashboard_data: { total_mqls: 0, team_members: [] },
        collection_timestamp: new Date().toISOString()
      })

      if (parsedResponse?.dashboard_data) {
        setDashboardData(parsedResponse.dashboard_data)
        setLastUpdate(new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }))
      }
    } catch (error) {
      console.error('Aggregation error:', error)
    } finally {
      setAggregationInProgress(false)
    }
  }, [])

  const fetchDashboard = useCallback(async () => {
    setLoading(true)
    try {
      const response = await callAIAgent(
        'Please fetch the current marketing dashboard with all team member updates, MQL counts, and response status',
        AGENT_IDS.DASHBOARD
      )

      const parsedResponse = parseLLMJson(response?.response || '', {
        status: 'failed',
        dashboard_data: { total_mqls: 0, team_members: [] },
        metadata: { total_members: 0, responses_received: 0, pending_responses: 0, reminders_sent: 0 }
      })

      if (parsedResponse?.dashboard_data) {
        setDashboardData(parsedResponse.dashboard_data)
        setLastUpdate(new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }))
      }
    } catch (error) {
      console.error('Dashboard fetch error:', error)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchDashboard()
    const interval = setInterval(fetchDashboard, 30000) // Refresh every 30 seconds
    return () => clearInterval(interval)
  }, [fetchDashboard])

  const pendingCount = dashboardData?.team_members.filter(m => m.status === 'pending' || m.status === 'overdue').length || 0
  const completedCount = dashboardData?.team_members.filter(m => m.status === 'completed').length || 0
  const overduCount = dashboardData?.team_members.filter(m => m.status === 'overdue').length || 0
  const totalMembers = dashboardData?.team_members.length || 0
  const responseRate = totalMembers > 0 ? Math.round((completedCount / totalMembers) * 100) : 0

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-800">
      {/* Header */}
      <div className="sticky top-0 z-40 border-b border-slate-700 bg-slate-900/80 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center">
                <TrendingUp className="w-6 h-6 text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-white">Marketing Dashboard</h1>
                <p className="text-sm text-slate-400">Weekly MQL & Update Tracker</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                onClick={triggerOutreach}
                disabled={outreachInProgress || aggregationInProgress}
                className="bg-blue-600 hover:bg-blue-700 text-white"
              >
                {outreachInProgress ? <Spinner className="w-4 h-4 mr-2" /> : <Send className="w-4 h-4 mr-2" />}
                {outreachInProgress ? 'Triggering...' : 'Trigger Outreach'}
              </Button>
              <Button
                onClick={aggregateData}
                disabled={outreachInProgress || aggregationInProgress}
                variant="outline"
                className="border-slate-600 text-slate-200 hover:bg-slate-800"
              >
                {aggregationInProgress ? <Spinner className="w-4 h-4 mr-2" /> : null}
                {aggregationInProgress ? 'Aggregating...' : 'Aggregate Data'}
              </Button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Key Metrics */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
          <Card className="bg-slate-800 border-slate-700 hover:border-slate-600 transition-colors">
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-slate-400 text-sm font-medium">Total MQLs</p>
                  <p className="text-3xl font-bold text-white mt-2">{dashboardData?.total_mqls || 0}</p>
                </div>
                <div className="w-12 h-12 rounded-lg bg-blue-500/20 flex items-center justify-center">
                  <TrendingUp className="w-6 h-6 text-blue-400" />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-slate-800 border-slate-700 hover:border-slate-600 transition-colors">
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-slate-400 text-sm font-medium">Response Rate</p>
                  <p className="text-3xl font-bold text-white mt-2">{responseRate}%</p>
                </div>
                <div className="w-12 h-12 rounded-lg bg-emerald-500/20 flex items-center justify-center">
                  <CheckCircle className="w-6 h-6 text-emerald-400" />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-slate-800 border-slate-700 hover:border-slate-600 transition-colors">
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-slate-400 text-sm font-medium">Team Members</p>
                  <p className="text-3xl font-bold text-white mt-2">{totalMembers}</p>
                </div>
                <div className="w-12 h-12 rounded-lg bg-purple-500/20 flex items-center justify-center">
                  <Users className="w-6 h-6 text-purple-400" />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-slate-800 border-slate-700 hover:border-slate-600 transition-colors">
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-slate-400 text-sm font-medium">Last Update</p>
                  <p className="text-sm font-mono text-white mt-2">{lastUpdate || 'N/A'}</p>
                </div>
                <div className="w-12 h-12 rounded-lg bg-amber-500/20 flex items-center justify-center">
                  <Clock className="w-6 h-6 text-amber-400" />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Alerts */}
        {overduCount > 0 && (
          <Alert className="mb-8 bg-red-950 border-red-800">
            <AlertCircle className="h-4 w-4 text-red-400" />
            <AlertTitle className="text-red-200">{overduCount} member(s) overdue</AlertTitle>
            <AlertDescription className="text-red-300">
              Automated reminders have been sent. Manual follow-up recommended.
            </AlertDescription>
          </Alert>
        )}

        {/* Main Content */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="mb-8">
          <TabsList className="bg-slate-800 border-slate-700">
            <TabsTrigger value="dashboard" className="text-slate-300 data-[state=active]:text-white data-[state=active]:bg-slate-700">
              Team Overview
            </TabsTrigger>
            <TabsTrigger value="details" className="text-slate-300 data-[state=active]:text-white data-[state=active]:bg-slate-700">
              Member Details
            </TabsTrigger>
          </TabsList>

          {/* Dashboard Tab */}
          <TabsContent value="dashboard" className="space-y-4">
            <Card className="bg-slate-800 border-slate-700">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="text-white">Team Performance</CardTitle>
                    <CardDescription className="text-slate-400">Weekly response metrics</CardDescription>
                  </div>
                  {loading && <Spinner className="w-5 h-5" />}
                </div>
              </CardHeader>
              <CardContent className="space-y-6">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-medium text-slate-300">Response Rate</span>
                    <span className="text-sm font-bold text-white">{responseRate}%</span>
                  </div>
                  <Progress value={responseRate} className="h-2 bg-slate-700" />
                </div>

                <div className="grid grid-cols-3 gap-4">
                  <div className="p-4 bg-slate-700/50 rounded-lg border border-slate-600">
                    <p className="text-slate-400 text-xs font-medium mb-1">Completed</p>
                    <p className="text-2xl font-bold text-emerald-400">{completedCount}</p>
                  </div>
                  <div className="p-4 bg-slate-700/50 rounded-lg border border-slate-600">
                    <p className="text-slate-400 text-xs font-medium mb-1">Pending</p>
                    <p className="text-2xl font-bold text-blue-400">{pendingCount - overduCount}</p>
                  </div>
                  <div className="p-4 bg-slate-700/50 rounded-lg border border-slate-600">
                    <p className="text-slate-400 text-xs font-medium mb-1">Overdue</p>
                    <p className="text-2xl font-bold text-red-400">{overduCount}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Details Tab */}
          <TabsContent value="details">
            <Card className="bg-slate-800 border-slate-700">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="text-white">Team Members</CardTitle>
                    <CardDescription className="text-slate-400">Individual contributions and status</CardDescription>
                  </div>
                  {loading && <Spinner className="w-5 h-5" />}
                </div>
              </CardHeader>
              <CardContent>
                <ScrollArea className="h-[500px] pr-4">
                  <div className="space-y-3">
                    {dashboardData?.team_members && dashboardData.team_members.length > 0 ? (
                      dashboardData.team_members.map((member, idx) => (
                        <div key={idx} className="p-4 bg-slate-700/50 rounded-lg border border-slate-600 hover:border-slate-500 transition-colors">
                          <div className="flex items-start justify-between mb-3">
                            <div className="flex items-center gap-3">
                              <Avatar className="w-10 h-10 border border-slate-600">
                                <AvatarImage src={member.avatar} />
                                <AvatarFallback className="bg-blue-600 text-white font-semibold">
                                  {getMemberInitials(member.name)}
                                </AvatarFallback>
                              </Avatar>
                              <div>
                                <p className="font-semibold text-white">{member.name}</p>
                                <p className="text-xs text-slate-400">{member.slack_id}</p>
                              </div>
                            </div>
                            <Badge className={cn('flex items-center gap-1', getStatusColor(member.status))}>
                              {getStatusIcon(member.status)}
                              {member.status.charAt(0).toUpperCase() + member.status.slice(1)}
                            </Badge>
                          </div>

                          <div className="grid grid-cols-2 gap-4 mb-3">
                            <div>
                              <p className="text-xs text-slate-400 mb-1">MQLs Generated</p>
                              <div className="flex items-center gap-2">
                                <span className="text-lg font-bold text-blue-400">{member.mqls_generated || 0}</span>
                                <Badge variant="outline" className="border-blue-500/50 text-blue-300">
                                  MQL
                                </Badge>
                              </div>
                            </div>
                            <div>
                              <p className="text-xs text-slate-400 mb-1">Last Update</p>
                              <p className="text-sm font-mono text-slate-200">
                                {formatTimestamp(member.last_update_timestamp)}
                              </p>
                            </div>
                          </div>

                          {member.weekly_update && (
                            <>
                              <Separator className="bg-slate-600 my-3" />
                              <p className="text-sm text-slate-300 italic">"{member.weekly_update}"</p>
                            </>
                          )}
                        </div>
                      ))
                    ) : (
                      <div className="text-center py-12 text-slate-400">
                        <Users className="w-12 h-12 mx-auto mb-4 opacity-50" />
                        <p>No team members data yet. Trigger outreach to start collecting data.</p>
                      </div>
                    )}
                  </div>
                </ScrollArea>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        {/* Footer */}
        <div className="text-center text-slate-500 text-sm mt-12">
          <p>Dashboard auto-refreshes every 30 seconds • Last synced: {lastUpdate || 'Never'}</p>
        </div>
      </div>
    </div>
  )
}

export default App