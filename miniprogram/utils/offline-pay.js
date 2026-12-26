// 线下收款与退款对账文案工具（平台不经手资金、不发起任何在线扣款）

function payStatusLabel(payStatus) {
  const map = {
    free: '免费局无需缴费',
    unpaid: '待线下缴费给群主',
    paid: '群主已确认线下收款',
    refund_pending: '待群主线下退还',
    refunded: '群主已标记线下退还',
    unpaid_closed: '已取消 · 未登记收款',
  };
  return map[payStatus] || '状态未知';
}

function refundStatusLabel(status) {
  const map = {
    pending_offline: '待群主线下退还',
    offline_done: '已线下退还（群主标记）',
  };
  return map[status] || '待核对';
}

function confirmCancelContent(opts) {
  const { isWaitlist, amountYuan, canSelfCancel } = opts;
  if (isWaitlist) {
    return '退出候补不影响你之后重新报名。候补期间平台建议先不转账；若你已私下转账给群主，请自行联系群主退回。';
  }
  if (canSelfCancel) {
    if (Number(amountYuan) > 0) {
      return `取消后名额立即释放，候补球友会按序递补。注意：平台不会自动退款，若你已线下转账 ¥${amountYuan} 给群主，请取消后自行联系群主退回。`;
    }
    return '取消后名额立即释放，候补球友会按序自动递补。';
  }
  return '距活动开始已不足 24 小时，正式报名不支持自助取消，可联系群主在后台帮你取消。';
}

module.exports = {
  payStatusLabel,
  refundStatusLabel,
  confirmCancelContent,
};
