import '@adonisjs/core/types/http'

type ParamValue = string | number | bigint | boolean

export type ScannedRoutes = {
  ALL: {
    'home': { paramsTuple?: []; params?: {} }
    'information.about': { paramsTuple?: []; params?: {} }
    'information.terms': { paramsTuple?: []; params?: {} }
    'information.privacy': { paramsTuple?: []; params?: {} }
    'language.update': { paramsTuple?: []; params?: {} }
    'new_account.create': { paramsTuple?: []; params?: {} }
    'new_account.store': { paramsTuple?: []; params?: {} }
    'session.create': { paramsTuple?: []; params?: {} }
    'session.store': { paramsTuple?: []; params?: {} }
    'dashboard': { paramsTuple?: []; params?: {} }
    'session.destroy': { paramsTuple?: []; params?: {} }
    'profile.show': { paramsTuple?: []; params?: {} }
    'profile.videos': { paramsTuple?: []; params?: {} }
    'profile.update': { paramsTuple?: []; params?: {} }
    'profile.follow': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'profile.unfollow': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'videos.uploads.start': { paramsTuple?: []; params?: {} }
    'videos.uploads.complete': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'videos.upload': { paramsTuple?: []; params?: {} }
    'videos.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'videos.like': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'videos.unlike': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'videos.comments.store': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'videos.comments.destroy': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'commentId': ParamValue} }
    'profile.public': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'profile.publicVideos': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'videos.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin.users.index': { paramsTuple?: []; params?: {} }
    'admin.videos.index': { paramsTuple?: []; params?: {} }
  }
  GET: {
    'home': { paramsTuple?: []; params?: {} }
    'information.about': { paramsTuple?: []; params?: {} }
    'information.terms': { paramsTuple?: []; params?: {} }
    'information.privacy': { paramsTuple?: []; params?: {} }
    'new_account.create': { paramsTuple?: []; params?: {} }
    'session.create': { paramsTuple?: []; params?: {} }
    'dashboard': { paramsTuple?: []; params?: {} }
    'profile.show': { paramsTuple?: []; params?: {} }
    'profile.videos': { paramsTuple?: []; params?: {} }
    'videos.upload': { paramsTuple?: []; params?: {} }
    'profile.public': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'profile.publicVideos': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'videos.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin.users.index': { paramsTuple?: []; params?: {} }
    'admin.videos.index': { paramsTuple?: []; params?: {} }
  }
  HEAD: {
    'home': { paramsTuple?: []; params?: {} }
    'information.about': { paramsTuple?: []; params?: {} }
    'information.terms': { paramsTuple?: []; params?: {} }
    'information.privacy': { paramsTuple?: []; params?: {} }
    'new_account.create': { paramsTuple?: []; params?: {} }
    'session.create': { paramsTuple?: []; params?: {} }
    'dashboard': { paramsTuple?: []; params?: {} }
    'profile.show': { paramsTuple?: []; params?: {} }
    'profile.videos': { paramsTuple?: []; params?: {} }
    'videos.upload': { paramsTuple?: []; params?: {} }
    'profile.public': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'profile.publicVideos': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'videos.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'admin.users.index': { paramsTuple?: []; params?: {} }
    'admin.videos.index': { paramsTuple?: []; params?: {} }
  }
  POST: {
    'language.update': { paramsTuple?: []; params?: {} }
    'new_account.store': { paramsTuple?: []; params?: {} }
    'session.store': { paramsTuple?: []; params?: {} }
    'session.destroy': { paramsTuple?: []; params?: {} }
    'profile.follow': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'videos.uploads.start': { paramsTuple?: []; params?: {} }
    'videos.uploads.complete': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'videos.like': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'videos.comments.store': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
  PATCH: {
    'profile.update': { paramsTuple?: []; params?: {} }
  }
  DELETE: {
    'profile.unfollow': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'videos.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'videos.unlike': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'videos.comments.destroy': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'commentId': ParamValue} }
  }
}
declare module '@adonisjs/core/types/http' {
  export interface RoutesList extends ScannedRoutes {}
}