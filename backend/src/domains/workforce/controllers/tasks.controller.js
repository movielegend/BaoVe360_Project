'use strict';
const { getPool, sql }    = require('../../../database/connection');
const createTasksService  = require('../services/tasks.service');
const logger              = require('../../../../utils/logger');

const svc = createTasksService({ getPool, sql });

async function getMyTasks(req, res) {
  try {
    const rows = await svc.getMyTasks(req.user.id);
    res.json(rows);
  } catch (err) {
    req.log.error({ err }, '[TASKS] getMyTasks');
    res.status(500).json({ error: err.message });
  }
}

async function getCheckoutPending(req, res) {
  try {
    const rows = await svc.getCheckoutPending(req.user.id);
    res.json(rows);
  } catch (err) {
    req.log.error({ err }, '[TASKS] getCheckoutPending');
    res.status(500).json({ error: err.message });
  }
}

async function getTaskDetail(req, res) {
  try {
    const taskId = parseInt(req.params.id, 10);
    const result = await svc.getTaskDetail(taskId, req.user.id, req.user.role);
    if (result.notFound)  return res.status(404).json({ error: 'Không tìm thấy công việc' });
    if (result.forbidden) return res.status(403).json({ error: 'Bạn không có quyền xem công việc này' });
    res.json(result.task);
  } catch (err) {
    req.log.error({ err }, '[TASKS] getTaskDetail');
    res.status(500).json({ error: err.message });
  }
}

async function markTaskViewed(req, res) {
  try {
    await svc.markTaskViewed(parseInt(req.params.id, 10), req.user.id);
    res.json({ message: 'Đã đánh dấu đã xem' });
  } catch (err) {
    req.log.error({ err }, '[TASKS] markTaskViewed');
    res.status(500).json({ error: err.message });
  }
}

async function startTask(req, res) {
  try {
    const result = await svc.startTask(parseInt(req.params.id, 10), req.user.id, req.user.role);
    if (result.notFound)     return res.status(404).json({ error: 'Không tìm thấy công việc' });
    if (result.forbidden)    return res.status(403).json({ error: 'Bạn không có quyền thực hiện hành động này' });
    if (result.invalidStatus) return res.status(409).json({ error: 'Công việc không thể bắt đầu từ trạng thái hiện tại', currentStatus: result.status });
    res.json({ message: 'Đã bắt đầu công việc' });
  } catch (err) {
    req.log.error({ err }, '[TASKS] startTask');
    res.status(500).json({ error: err.message });
  }
}

async function pauseTask(req, res) {
  try {
    const { note } = req.body;
    const result   = await svc.pauseTask(parseInt(req.params.id, 10), req.user.id, req.user.role, note);
    if (result.notFound)     return res.status(404).json({ error: 'Không tìm thấy công việc' });
    if (result.forbidden)    return res.status(403).json({ error: 'Bạn không có quyền thực hiện hành động này' });
    if (result.invalidStatus) return res.status(409).json({ error: 'Chỉ có thể tạm dừng công việc đang thực hiện' });
    res.json({ message: 'Đã tạm dừng công việc' });
  } catch (err) {
    req.log.error({ err }, '[TASKS] pauseTask');
    res.status(500).json({ error: err.message });
  }
}

async function completeTask(req, res) {
  try {
    const { note, completionPhotoUri } = req.body;
    const result = await svc.completeTask(parseInt(req.params.id, 10), req.user.id, req.user.role, { note, completionPhotoUri });
    if (result.notFound)       return res.status(404).json({ error: 'Không tìm thấy công việc' });
    if (result.forbidden)      return res.status(403).json({ error: 'Bạn không có quyền thực hiện hành động này' });
    if (result.terminalStatus) return res.status(409).json({ error: `Công việc đã ở trạng thái "${result.status}"` });
    if (result.requiresPhoto)  return res.status(400).json({ error: 'Công việc này yêu cầu ảnh hoàn thành', code: 'PHOTO_REQUIRED' });
    if (result.pendingChildren) return res.status(409).json({ error: 'Vẫn còn công việc con chưa hoàn thành', code: 'PENDING_CHILDREN' });
    res.json({ message: 'Đã hoàn thành công việc' });
  } catch (err) {
    req.log.error({ err }, '[TASKS] completeTask');
    res.status(500).json({ error: err.message });
  }
}

async function cancelTask(req, res) {
  try {
    const { note } = req.body;
    const result   = await svc.cancelTask(parseInt(req.params.id, 10), req.user.id, req.user.role, note);
    if (result.notFound)  return res.status(404).json({ error: 'Không tìm thấy công việc' });
    if (result.forbidden) return res.status(403).json({ error: 'Bạn không có quyền huỷ công việc này' });
    res.json({ message: 'Đã huỷ công việc' });
  } catch (err) {
    req.log.error({ err }, '[TASKS] cancelTask');
    res.status(500).json({ error: err.message });
  }
}

async function requestExtension(req, res) {
  try {
    const { reason, newDeadline } = req.body;
    if (!reason || !newDeadline) return res.status(400).json({ error: 'Thiếu lý do hoặc hạn mới' });
    const result = await svc.requestExtension(parseInt(req.params.id, 10), req.user.id, { reason, newDeadline });
    if (result.notFound)      return res.status(404).json({ error: 'Không tìm thấy công việc' });
    if (result.forbidden)     return res.status(403).json({ error: 'Bạn không có quyền xin gia hạn công việc này' });
    if (result.terminalStatus) return res.status(409).json({ error: `Công việc đã ở trạng thái "${result.status}"` });
    if (result.invalidDeadline) return res.status(400).json({ error: 'Ngày gia hạn không hợp lệ' });
    if (result.alreadyPending)  return res.status(409).json({ error: 'Đã có yêu cầu gia hạn đang chờ duyệt', code: 'EXTENSION_PENDING' });
    res.json({ message: 'Đã gửi yêu cầu gia hạn' });
  } catch (err) {
    req.log.error({ err }, '[TASKS] requestExtension');
    res.status(500).json({ error: err.message });
  }
}

async function submitCheckout(req, res) {
  try {
    const { updates } = req.body;
    if (!Array.isArray(updates)) return res.status(400).json({ error: 'updates phải là mảng' });
    await svc.submitCheckout(req.user.id, updates);
    res.json({ message: 'Đã gửi báo cáo checkout' });
  } catch (err) {
    req.log.error({ err }, '[TASKS] submitCheckout');
    res.status(500).json({ error: err.message });
  }
}

async function getTaskStats(req, res) {
  try {
    const stats = await svc.getTaskStats();
    res.json(stats);
  } catch (err) {
    req.log.error({ err }, '[TASKS] getTaskStats');
    res.status(500).json({ error: err.message });
  }
}

async function getLeaderKPI(req, res) {
  try {
    const rows = await svc.getLeaderKPI(req.query.date);
    res.json(rows);
  } catch (err) {
    req.log.error({ err }, '[TASKS] getLeaderKPI');
    res.status(500).json({ error: err.message });
  }
}

async function getLeaderOverview(req, res) {
  try {
    const result = await svc.getLeaderOverview(parseInt(req.params.leaderId, 10));
    if (result.notFound) return res.status(404).json({ error: 'Leader không tồn tại' });
    res.json(result);
  } catch (err) {
    req.log.error({ err }, '[TASKS] getLeaderOverview');
    res.status(500).json({ error: err.message });
  }
}

async function listAdminTasks(req, res) {
  try {
    const { status, ownerId } = req.query;
    const rows = await svc.listAdminTasks({ status, ownerId, userId: req.user.id, role: req.user.role });
    res.json(rows);
  } catch (err) {
    req.log.error({ err }, '[TASKS] listAdminTasks');
    res.status(500).json({ error: err.message });
  }
}

async function getAdminTaskDetail(req, res) {
  try {
    const result = await svc.getAdminTaskDetail(parseInt(req.params.id, 10), req.user.id, req.user.role);
    if (result.notFound)  return res.status(404).json({ error: 'Không tìm thấy công việc' });
    if (result.forbidden) return res.status(403).json({ error: 'Bạn không có quyền xem công việc này' });
    res.json(result.task);
  } catch (err) {
    req.log.error({ err }, '[TASKS] getAdminTaskDetail');
    res.status(500).json({ error: err.message });
  }
}

async function createTask(req, res) {
  try {
    const result = await svc.createTask(req.body, req.user.id, req.user.role);
    if (result.missingTitle) return res.status(400).json({ error: 'Tiêu đề không được trống' });
    if (result.notLeader)    return res.status(400).json({ error: 'Người được giao phải là trưởng nhóm' });
    res.status(201).json({ id: result.id, message: 'Tạo công việc thành công' });
  } catch (err) {
    req.log.error({ err }, '[TASKS] createTask');
    res.status(500).json({ error: err.message });
  }
}

async function updateTask(req, res) {
  try {
    const result = await svc.updateTask(parseInt(req.params.id, 10), req.body, req.user.id, req.user.role);
    if (result.notFound)  return res.status(404).json({ error: 'Không tìm thấy công việc' });
    if (result.forbidden) return res.status(403).json({ error: 'Bạn không có quyền cập nhật công việc này' });
    res.json({ message: 'Cập nhật công việc thành công' });
  } catch (err) {
    req.log.error({ err }, '[TASKS] updateTask');
    res.status(500).json({ error: err.message });
  }
}

async function softDeleteTask(req, res) {
  try {
    const result = await svc.softDeleteTask(parseInt(req.params.id, 10), req.user.id, req.user.role);
    if (result.notFound)  return res.status(404).json({ error: 'Không tìm thấy công việc' });
    if (result.forbidden) return res.status(403).json({ error: 'Bạn không có quyền xoá công việc này' });
    res.json({ message: 'Đã xoá công việc' });
  } catch (err) {
    req.log.error({ err }, '[TASKS] softDeleteTask');
    res.status(500).json({ error: err.message });
  }
}

async function listDepartments(req, res) {
  try {
    const rows = await svc.listDepartments();
    res.json(rows);
  } catch (err) {
    req.log.error({ err }, '[TASKS] listDepartments');
    res.status(500).json({ error: err.message });
  }
}

async function createDepartment(req, res) {
  try {
    const result = await svc.createDepartment(req.body);
    if (result.missingName) return res.status(400).json({ error: 'Tên phòng ban không được trống' });
    res.status(201).json({ id: result.id, message: 'Tạo phòng ban thành công' });
  } catch (err) {
    req.log.error({ err }, '[TASKS] createDepartment');
    res.status(500).json({ error: err.message });
  }
}

async function updateDepartment(req, res) {
  try {
    await svc.updateDepartment(parseInt(req.params.id, 10), req.body);
    res.json({ message: 'Cập nhật phòng ban thành công' });
  } catch (err) {
    req.log.error({ err }, '[TASKS] updateDepartment');
    res.status(500).json({ error: err.message });
  }
}

async function listTaskAssignments(req, res) {
  try {
    const rows = await svc.listTaskAssignments({ date: req.query.date, userId: req.query.userId });
    res.json(rows);
  } catch (err) {
    req.log.error({ err }, '[TASKS] listTaskAssignments');
    res.status(500).json({ error: err.message });
  }
}

async function createTaskAssignment(req, res) {
  try {
    const { taskId, userId, assignedDate, deadline, note } = req.body;
    if (!taskId || !userId || !assignedDate || !deadline)
      return res.status(400).json({ error: 'Thiếu taskId, userId, assignedDate hoặc deadline' });
    const result = await svc.createTaskAssignment({ taskId, userId, assignedDate, deadline, note, assignedById: req.user.id });
    if (result.invalidDeadline) return res.status(400).json({ error: 'Deadline không hợp lệ' });
    res.status(201).json({ id: result.id, message: 'Tạo phân công thành công' });
  } catch (err) {
    req.log.error({ err }, '[TASKS] createTaskAssignment');
    res.status(500).json({ error: err.message });
  }
}

async function updateTaskAssignment(req, res) {
  try {
    await svc.updateTaskAssignment(parseInt(req.params.id, 10), req.body, req.user.id);
    res.json({ message: 'Cập nhật phân công thành công' });
  } catch (err) {
    req.log.error({ err }, '[TASKS] updateTaskAssignment');
    res.status(500).json({ error: err.message });
  }
}

async function deleteTaskAssignment(req, res) {
  try {
    await svc.deleteTaskAssignment(parseInt(req.params.id, 10));
    res.json({ message: 'Đã xoá phân công' });
  } catch (err) {
    req.log.error({ err }, '[TASKS] deleteTaskAssignment');
    res.status(500).json({ error: err.message });
  }
}

async function getLeaderMyTasks(req, res) {
  try {
    const rows = await svc.getLeaderMyTasks(req.user.id);
    res.json(rows);
  } catch (err) {
    req.log.error({ err }, '[TASKS] getLeaderMyTasks');
    res.status(500).json({ error: err.message });
  }
}

async function getLeaderTeamTasks(req, res) {
  try {
    const rows = await svc.getLeaderTeamTasks(req.user.id);
    res.json(rows);
  } catch (err) {
    req.log.error({ err }, '[TASKS] getLeaderTeamTasks');
    res.status(500).json({ error: err.message });
  }
}

async function getLeaderTeam(req, res) {
  try {
    const rows = await svc.getLeaderTeam(req.user.id);
    res.json(rows);
  } catch (err) {
    req.log.error({ err }, '[TASKS] getLeaderTeam');
    res.status(500).json({ error: err.message });
  }
}

async function getLeaderTeamProgress(req, res) {
  try {
    const rows = await svc.getLeaderTeamProgress(req.user.id);
    res.json(rows);
  } catch (err) {
    req.log.error({ err }, '[TASKS] getLeaderTeamProgress');
    res.status(500).json({ error: err.message });
  }
}

async function acceptTask(req, res) {
  try {
    const result = await svc.acceptTask(parseInt(req.params.id, 10), req.user.id);
    if (result.notFound)     return res.status(404).json({ error: 'Không tìm thấy công việc hoặc bạn không có quyền' });
    if (result.invalidStatus) return res.status(409).json({ error: 'Công việc không ở trạng thái mới' });
    res.json({ message: 'Đã nhận công việc' });
  } catch (err) {
    req.log.error({ err }, '[TASKS] acceptTask');
    res.status(500).json({ error: err.message });
  }
}

async function createSubtask(req, res) {
  try {
    const result = await svc.createSubtask(parseInt(req.params.id, 10), req.body, req.user.id);
    if (result.missingTitle)   return res.status(400).json({ error: 'Tiêu đề không được trống' });
    if (result.forbidden)      return res.status(403).json({ error: 'Bạn không có quyền tạo công việc con này' });
    if (result.notTeamMember)  return res.status(400).json({ error: 'Nhân viên không thuộc nhóm của bạn' });
    res.status(201).json({ id: result.id, message: 'Tạo công việc con thành công' });
  } catch (err) {
    req.log.error({ err }, '[TASKS] createSubtask');
    res.status(500).json({ error: err.message });
  }
}

async function getPendingExtensions(req, res) {
  try {
    const rows = await svc.getPendingExtensions(req.user.id);
    res.json(rows);
  } catch (err) {
    req.log.error({ err }, '[TASKS] getPendingExtensions');
    res.status(500).json({ error: err.message });
  }
}

async function reviewExtension(req, res) {
  try {
    const { action } = req.body;
    const result     = await svc.reviewExtension(parseInt(req.params.id, 10), { action }, req.user.id, req.user.role);
    if (result.invalidAction) return res.status(400).json({ error: 'action phải là approve hoặc reject' });
    if (result.notFound)      return res.status(404).json({ error: 'Không tìm thấy yêu cầu gia hạn' });
    if (result.forbidden)     return res.status(403).json({ error: 'Bạn không có quyền duyệt yêu cầu này' });
    res.json({ message: action === 'approve' ? 'Đã duyệt gia hạn' : 'Đã từ chối gia hạn' });
  } catch (err) {
    req.log.error({ err }, '[TASKS] reviewExtension');
    res.status(500).json({ error: err.message });
  }
}

async function getLeaderTasks(req, res) {
  try {
    const rows = await svc.getLeaderTasks(req.user.id, req.query.date);
    res.json(rows);
  } catch (err) {
    req.log.error({ err }, '[TASKS] getLeaderTasks');
    res.status(500).json({ error: err.message });
  }
}

async function createLeaderTaskAssignment(req, res) {
  try {
    const { taskId, userId, assignedDate, deadline, note } = req.body;
    if (!taskId || !userId || !assignedDate || !deadline)
      return res.status(400).json({ error: 'Thiếu taskId, userId, assignedDate hoặc deadline' });
    const result = await svc.createLeaderTaskAssignment({ taskId, userId, assignedDate, deadline, note, assignedById: req.user.id, leaderId: req.user.id });
    if (result.notTeamMember)   return res.status(403).json({ error: 'Nhân viên không thuộc nhóm của bạn' });
    if (result.invalidDeadline) return res.status(400).json({ error: 'Deadline không hợp lệ' });
    res.status(201).json({ id: result.id, message: 'Phân công thành công' });
  } catch (err) {
    req.log.error({ err }, '[TASKS] createLeaderTaskAssignment');
    res.status(500).json({ error: err.message });
  }
}

async function getLeaders(req, res) {
  try {
    const rows = await svc.getLeaders();
    res.json(rows);
  } catch (err) {
    req.log.error({ err }, '[TASKS] getLeaders');
    res.status(500).json({ error: err.message });
  }
}

async function setLeader(req, res) {
  try {
    const { leaderId } = req.body;
    const result = await svc.setLeader(parseInt(req.params.id, 10), leaderId);
    if (result?.wrongDepartment) return res.status(400).json({ error: 'Leader và nhân viên phải thuộc cùng phòng ban' });
    res.json({ message: 'Đã cập nhật leader' });
  } catch (err) {
    req.log.error({ err }, '[TASKS] setLeader');
    res.status(500).json({ error: err.message });
  }
}

async function getAllEmployees(req, res) {
  try {
    const rows = await svc.getAllEmployees();
    res.json(rows);
  } catch (err) {
    req.log.error({ err }, '[TASKS] getAllEmployees');
    res.status(500).json({ error: err.message });
  }
}

module.exports = {
  getMyTasks, getCheckoutPending, getTaskDetail, markTaskViewed, startTask, pauseTask,
  completeTask, cancelTask, requestExtension, submitCheckout,
  getTaskStats, getLeaderKPI, getLeaderOverview, listAdminTasks, getAdminTaskDetail,
  createTask, updateTask, softDeleteTask,
  listDepartments, createDepartment, updateDepartment,
  listTaskAssignments, createTaskAssignment, updateTaskAssignment, deleteTaskAssignment,
  getLeaderMyTasks, getLeaderTeamTasks, getLeaderTeam, getLeaderTeamProgress, acceptTask, createSubtask,
  getPendingExtensions, reviewExtension, getLeaderTasks, createLeaderTaskAssignment,
  getLeaders, setLeader, getAllEmployees,
};
