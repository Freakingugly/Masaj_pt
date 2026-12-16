(function(root){
  function createActionDispatcher(deps){
    const {hap}=deps;
    const handlers=[
      root.MasajPatientActions.createPatientActions(deps),
      root.MasajSpecialistActions.createSpecialistActions(deps),
      root.MasajAdminActions.createAdminActions(deps),
      root.MasajNavigationActions.createNavigationActions(deps)
    ];
    return function act(a,d,el){
      hap();
      for(const handle of handlers)if(handle(a,d,el))return;
    };
  }
  root.MasajActions=Object.freeze({createActionDispatcher});
})(window);
