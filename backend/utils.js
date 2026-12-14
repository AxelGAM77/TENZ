/**
 * TENZ — Utilidades compartidas del servidor
 */

'use strict';

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function cleanText(value, max = 240) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

// Búsqueda sin acentos ni mayúsculas: "nebula" encuentra "Nébula X".
function foldText(value, max = 240) {
  return cleanText(value, max)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

module.exports = {
  httpError,
  cleanText,
  foldText,
};
